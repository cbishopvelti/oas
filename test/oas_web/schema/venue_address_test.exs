defmodule OasWeb.Schema.VenueAddressTest do
  @moduledoc """
  A venue has an optional address and map pin (latitude and longitude). Saving
  looks the pin up from the address unless the admin placed it by hand.
  """
  use Oas.DataCase, async: false

  @mutation """
  mutation ($id: Int, $name: String!, $address: String, $latitude: Float, $longitude: Float) {
    training_where(id: $id, name: $name, credit_amount: "4", address: $address,
      latitude: $latitude, longitude: $longitude) {
      id address latitude longitude
    }
  }
  """

  def found(_address), do: {:ok, {51.752, -1.2577}}

  defp geocoder(function) do
    previous = Application.get_env(:oas, :geocoder)
    Application.put_env(:oas, :geocoder, {__MODULE__, function})
    on_exit(fn -> Application.put_env(:oas, :geocoder, previous) end)
  end

  defp save(variables) do
    variables = Map.put_new(variables, "name", "venue #{System.unique_integer()}")

    Absinthe.run(@mutation, OasWeb.Schema,
      variables: variables,
      context: %{current_member: %{is_admin: true}}
    )
  end

  defp save!(variables) do
    assert {:ok, %{data: %{"training_where" => venue}}} = save(variables)
    venue
  end

  test "a venue saves without an address" do
    assert %{"address" => nil, "latitude" => nil, "longitude" => nil} = save!(%{})
  end

  test "an address with no lookup available is saved without a pin" do
    venue = save!(%{"address" => "  1 High Street, Oxford  "})
    assert %{"address" => "1 High Street, Oxford", "latitude" => nil, "longitude" => nil} = venue

    assert %{address: "1 High Street, Oxford", latitude: nil, longitude: nil} =
             Oas.Repo.get!(Oas.Trainings.TrainingWhere, venue["id"])
  end

  test "the pin is looked up from the address" do
    geocoder(:found)
    assert %{"latitude" => 51.752, "longitude" => -1.2577} = save!(%{"address" => "1 High Street, Oxford"})
  end

  test "a pin placed by hand is kept, also on later saves" do
    geocoder(:found)
    venue = save!(%{"address" => "1 High Street, Oxford", "latitude" => 10.5, "longitude" => 20.25})
    assert %{"latitude" => 10.5, "longitude" => 20.25} = venue

    again = save!(Map.take(venue, ["id", "address", "latitude", "longitude"]))
    assert %{"latitude" => 10.5, "longitude" => 20.25} = again
  end

  test "changing the address moves the pin, clearing the pin looks it up again" do
    venue = save!(%{"address" => "1 High Street, Oxford", "latitude" => 10.5, "longitude" => 20.25})

    # No lookup available: the pin of the old address is dropped
    moved = save!(%{venue | "address" => "2 Low Street, Oxford"})
    assert %{"address" => "2 Low Street, Oxford", "latitude" => nil, "longitude" => nil} = moved

    geocoder(:found)
    assert %{"latitude" => 51.752, "longitude" => -1.2577} = save!(moved)

    by_hand = save!(%{moved | "latitude" => 1.0, "longitude" => 2.0})
    assert %{"latitude" => 1.0, "longitude" => 2.0} = by_hand
    assert %{"latitude" => 51.752, "longitude" => -1.2577} = save!(%{by_hand | "latitude" => nil, "longitude" => nil})
  end

  test "removing the address keeps a pin placed by hand" do
    venue = save!(%{"address" => "1 High Street, Oxford", "latitude" => 10.5, "longitude" => 20.25})
    assert %{"address" => nil, "latitude" => 10.5} = save!(%{venue | "address" => nil})
  end

  test "coordinates must be in range and set together" do
    assert {:ok, %{errors: [%{db_field: "latitude"}]}} = save(%{"latitude" => 91.0, "longitude" => 0.0})
    assert {:ok, %{errors: [%{db_field: "longitude"}]}} = save(%{"latitude" => 0.0, "longitude" => 181.0})
    assert {:ok, %{errors: [%{db_field: "longitude"}]}} = save(%{"latitude" => 10.0})
  end

  test "reads the first result of a geocoding response" do
    body = ~s({"status":"OK","results":[{"geometry":{"location":{"lat":51.752,"lng":-1}}}]})
    assert {:ok, {51.752, -1.0}} = Oas.Geocode.parse(body)
    assert {:error, "ZERO_RESULTS"} = Oas.Geocode.parse(~s({"status":"ZERO_RESULTS","results":[]}))
    assert {:error, :invalid_response} = Oas.Geocode.parse("<html>")
  end
end
