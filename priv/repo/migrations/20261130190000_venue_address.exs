defmodule Oas.Repo.Migrations.VenueAddress do
  use Ecto.Migration

  # Optional address and map pin for a venue. When latitude and longitude are
  # empty the map is placed from the address.
  def change do
    alter table(:training_where) do
      add :address, :string
      add :latitude, :float
      add :longitude, :float
    end
  end
end
