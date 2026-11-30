defmodule Oas.Repo.Migrations.ConfigShowNextTraining do
  use Ecto.Migration

  # When on, the public home page shows the next upcoming training beside the
  # home page content.
  def change do
    alter table(:config_config) do
      add :show_next_training, :boolean, default: false
    end
  end
end
