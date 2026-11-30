defmodule Oas.Gocardless do
  require Logger

  defp get_access_token(config) do
    req_body = <<"{\"secret_id\":\"#{config.gocardless_id}\", \"secret_key\":\"#{config.gocardless_key}\"}">>

    {:ok, status, _headers, client} = :hackney.request(
      :post, "https://bankaccountdata.gocardless.com/api/v2/token/new/", [
        {<<"accept">>, <<"application/json">>},
        {<<"Content-Type">>, <<"application/json">>}
      ],
      req_body
    )

    {:ok, response_string} = :hackney.body(client)
    if status != 200 do
      raise "Error: #{status} #{response_string}"
    end

    {:ok, %{
      "access" => access_token,
      "access_expires" => access_expires,
      "refresh" => refresh_token,
      "refresh_expires" => refresh_expires
    }} = JSON.decode(response_string)

    %{
      access_token: access_token,
      access_expires: access_expires,
      refresh_token: refresh_token,
      refresh_expires: refresh_expires
    }
  end

  # Oas.Gocardless.get_access_token
  def get_access_token do
    config = Oas.Settings.get_config()

    if (config.gocardless_id == nil || config.gocardless_key == nil) do
      {:noconfig}
    else
      {:ok, get_access_token(config)}
    end


  end

  def refresh_access_token(%{refresh_token: refresh_token}) do
    req_body = <<"{\"refresh\":\"#{refresh_token}\"}">>

    {:ok, 200, _headers, client} = :hackney.request(
      :post, "https://bankaccountdata.gocardless.com/api/v2/token/refresh/", [
        {<<"accept">>, <<"application/json">>},
        {<<"Content-Type">>, <<"application/json">>}
      ],
      req_body
    )

    {:ok, response_string} = :hackney.body(client)
    {:ok, %{
      "access" => access_token,
      "access_expires" => access_expires
    }} = JSON.decode(response_string)

    %{
      access_token: access_token,
      access_expires: access_expires,
    }
  end

  def get_headers(access_token) do
    [
      {<<"accept">>, <<"application/json">>},
      {<<"Content-Type">>, <<"application/json">>},
      {<<"Authorization">>, <<"Bearer #{access_token}">>}
    ]
  end

  def get_banks() do
    {:ok, access_token} = GenServer.call(Oas.Gocardless.AuthServer, :get_access_token)

    {:ok, 200, _headers, client} = :hackney.request(:get, institutions_url(),
      get_headers(access_token)
    )
    {:ok, response_string} = :hackney.body(client)
    {:ok, data} = JSON.decode(response_string)
    data
  end

  @doc "URL listing the banks in the society's bank_country (lower-cased, as GoCardless expects)."
  def institutions_url(country \\ Oas.Settings.get_config_value(:bank_country)) do
    country = String.downcase(country || "GB")
    "https://bankaccountdata.gocardless.com/api/v2/institutions/?country=#{URI.encode_www_form(country)}"
  end

  def get_requisitions(%{access_token: access_token}, %{institution_id: institution_id}) do
    url = "#{Application.fetch_env!(:oas, :app_url)}/config/gocardless/requisition"

    req_data = <<"{\"redirect\": \"#{url}\", \"institution_id\": \"#{institution_id}\", \"user_language\":\"EN\" }">>

    {:ok, _, _headers, client} = :hackney.request(:post, "https://bankaccountdata.gocardless.com/api/v2/requisitions/",
      get_headers(access_token),
      req_data
    )
    {:ok, response_string} = :hackney.body(client)
    {:ok, data} = JSON.decode(response_string)

    data
  end

  # Oas.Gocardless.get_accounts()
  def get_accounts() do
    with pid when pid != nil <- Process.whereis(Oas.Gocardless.AuthServer),
      {:ok, access_token} <- GenServer.call(Oas.Gocardless.AuthServer, :get_access_token),
      requisition_id <- Oas.Settings.get_config_value(:gocardless_requisition_id),
      {:ok, 200, _headers, client} <- :hackney.request(
      :get, "https://bankaccountdata.gocardless.com/api/v2/requisitions/#{requisition_id}/",
        get_headers(access_token)
      ) do
      {:ok, response_string} = :hackney.body(client)
      {:ok, data} = JSON.decode(response_string)

      data["accounts"]
    else
      {:ok, status, _headers, client} ->
        {:ok, response_string} = :hackney.body(client)
        {:ok, data} = JSON.decode(response_string)

        send_warning(:gocardless_get_accounts, "Gocardless, #{status}, #{data |> Map.get("summary", "¯\_(ツ)_/¯")}")
        []
      {:error, :no_access_token} ->
        []
      nil ->
        []
    end
  end
  def get_accounts(_) do
    []
  end

  def list_warnings() do
    :ets.tab2list(:global_warnings)
    |> Enum.map(fn {key, warning} ->
      %{
        key: key,
        warning: warning
      }
    end)
  end

  # Tells subscribed admin pages to refresh. Never raises: while the app is
  # still starting, OasWeb.Endpoint and Absinthe.Subscription may not be
  # running yet, and a failed UI notification must not stop the import.
  def publish(data, topics) do
    try do
      Absinthe.Subscription.publish(OasWeb.Endpoint, data, topics)
    rescue
      e ->
        Logger.debug("Gocardless publish skipped: #{Exception.message(e)}")
        :ok
    catch
      :exit, _ -> :ok
    end
  end

  def publish_trans_status, do: publish(%{}, gocardless_trans_status: "*")

  def send_warning(key, warning) do
    :ets.insert(:global_warnings, {key, warning})

    publish(list_warnings(), [global_warnings: "*"])
  end

  # Called from the GenServers' terminate/2 so that every crash, not just the
  # handled 401 case, leaves a visible reason in the UI.
  def report_stop(_server, reason) when reason in [:normal, :shutdown], do: :ok
  def report_stop(_server, {:shutdown, _}), do: :ok
  def report_stop(server, reason) do
    # This runs from terminate/2, so it must not crash if the database is
    # unreachable; fall back to UTC.
    now =
      try do
        Oas.Settings.now()
      rescue
        _ -> DateTime.utc_now()
      end

    stopped_on = now |> Calendar.strftime("%Y-%m-%d %H:%M:%S")
    Logger.error("Gocardless #{inspect(server)} stopped: #{format_exit_reason(reason)}")

    send_warning(:gocardless_stopped, "Gocardless #{inspect(server)} stopped on #{stopped_on}: #{format_exit_reason(reason)}")
    publish_trans_status()
  end

  def stopped_reason() do
    case :ets.lookup(:global_warnings, :gocardless_stopped) do
      [{_, reason}] -> reason
      [] ->
        case :ets.lookup(:global_warnings, :gocardless_get_accounts) do
          [{_, reason}] -> reason
          [] -> nil
        end
    end
  end

  def format_exit_reason({%{__struct__: mod} = ex, _stacktrace}) when is_exception(ex) do
    "#{inspect(mod)}: #{Exception.message(ex)}"
  end
  def format_exit_reason(reason), do: inspect(reason)

  def delete_warning(key) do
    :ets.delete(:global_warnings, key)
    items = :ets.tab2list(:global_warnings)
    |> Enum.map(fn {key, warning} ->
      %{
        key: key,
        warning: warning
      }
    end)

    publish(items, [global_warnings: "*"])
  end

  # Oas.Gocardless.delete_requisitions()
  def delete_requisitions() do
    {:ok, access_token} = GenServer.call(Oas.Gocardless.AuthServer, :get_access_token)
    requisition_id = Oas.Settings.get_config_value(:gocardless_requisition_id)

    {:ok, 200, _headers, client} = :hackney.request(
      :delete,
      "https://bankaccountdata.gocardless.com/api/v2/requisitions/#{requisition_id}/",
      get_headers(access_token)
    )
    {:ok, response_string} = :hackney.body(client)
    {:ok, data} = JSON.decode(response_string)
    {:ok, data}
  end

end
