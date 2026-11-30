defmodule Oas.Application do
  # See https://hexdocs.pm/elixir/Application.html
  # for more information on OTP Applications
  @moduledoc false

  use Application
  require Logger

  @impl true
  def start(_type, _args) do
    log_config_sources()

    children = [
      # Start the Ecto repository
      Oas.Repo,
      # Start the Telemetry supervisor
      OasWeb.Telemetry,
      # Start the PubSub system
      {Phoenix.PubSub, name: Oas.PubSub},
      OasWeb.Channels.LlmChannelPresence,
      {Registry, keys: :unique, name: OasWeb.Channels.LlmRegistry},
      # Start a worker by calling: Oas.Worker.start_link(arg)
      # {Oas.Worker, arg}
      Oas.BackupJob,
      Oas.Trainings.RecurringServer,
      {Task.Supervisor, name: Oas.TaskSupervisor},
      # Start the Endpoint (http/https)
      OasWeb.Endpoint,
      {Absinthe.Subscription, OasWeb.Endpoint},
      # After the endpoint and subscriptions, which it publishes to.
      Oas.Gocardless.Supervisor
    ]

    :ets.new(:user_table, [:named_table, :public, :set, read_concurrency: true])
    :ets.new(:global_warnings, [:set, :public, :named_table])

    # See https://hexdocs.pm/elixir/Supervisor.html
    # for other strategies and supported options
    opts = [strategy: :one_for_one, name: Oas.Supervisor, max_restarts: 1]
    Supervisor.start_link(children, opts)
  end

  # Logs which runtime settings came from environment variables and which
  # fell back to the config file (see config/runtime.exs). Names only.
  defp log_config_sources do
    case Application.get_env(:oas, :config_sources) do
      nil ->
        :ok

      sources ->
        Logger.info("Settings from environment: #{format_names(sources[:from_env])}")
        Logger.info("Settings from config file: #{format_names(sources[:from_file])}")
    end
  end

  defp format_names([]), do: "(none)"
  defp format_names(names), do: Enum.join(names, ", ")

  # Tell Phoenix to update the endpoint configuration
  # whenever the application is updated.
  @impl true
  def config_change(changed, _new, removed) do
    OasWeb.Endpoint.config_change(changed, removed)
    :ok
  end
end
