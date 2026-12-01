defmodule Oas.Repo.Migrations.TrainingName do
  use Ecto.Migration

  # Optional display name for a training (e.g. "Jam", "Christmas party"),
  # shown in the "What" column on My Bookings, and an optional default name on
  # a venue time copied to recurring events.
  def change do
    alter table(:trainings) do
      add :name, :string, null: true
    end

    alter table(:training_where_time) do
      add :name, :string, null: true
    end
  end
end
