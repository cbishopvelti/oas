defmodule Oas.Geocode do
  @moduledoc """
  Turns a venue address into a latitude and longitude with the Google
  Geocoding API. It needs the GOOGLE_MAPS_API_KEY environment variable; without
  it every lookup returns :error and venues keep empty coordinates (their map
  is then placed from the address by Google Maps itself).

  `config :oas, :geocoder, {Module, :function}` swaps the lookup, which the
  tests use to stay off the network.
  """
  require Logger

  @url "https://maps.googleapis.com/maps/api/geocode/json"

  @spec lookup(String.t()) :: {:ok, {float(), float()}} | :error
  def lookup(address) do
    # A multi-line address is looked up as one line
    address = address |> String.split(~r/\s*\n\s*/, trim: true) |> Enum.join(", ")
    {module, function} = Application.get_env(:oas, :geocoder, {__MODULE__, :google})
    apply(module, function, [address])
  end

  def disabled(_address), do: :error

  def google(address) do
    case System.get_env("GOOGLE_MAPS_API_KEY") do
      key when key in [nil, ""] -> :error
      key -> request(address, key)
    end
  end

  defp request(address, key) do
    url = @url <> "?" <> URI.encode_query(%{address: address, key: key})

    with {:ok, 200, _headers, client} <-
           :hackney.request(:get, url, [], "", connect_timeout: 5_000, recv_timeout: 5_000),
         {:ok, body} <- :hackney.body(client),
         {:ok, coordinates} <- parse(body) do
      {:ok, coordinates}
    else
      other ->
        # Never log the url, it holds the key
        Logger.warning("Geocoding #{inspect(address)} failed: #{inspect(other)}")
        :error
    end
  rescue
    error ->
      Logger.warning("Geocoding #{inspect(address)} failed: #{Exception.message(error)}")
      :error
  end

  @doc "Reads the first result out of a Geocoding API response body."
  def parse(body) do
    case Jason.decode(body) do
      {:ok, %{"status" => "OK", "results" => [%{"geometry" => %{"location" => %{"lat" => lat, "lng" => lng}}} | _]}}
      when is_number(lat) and is_number(lng) ->
        {:ok, {lat * 1.0, lng * 1.0}}

      {:ok, %{"status" => status}} ->
        {:error, status}

      _ ->
        {:error, :invalid_response}
    end
  end
end
