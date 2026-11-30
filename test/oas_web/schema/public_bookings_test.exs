defmodule OasWeb.Schema.PublicBookingsTest do
  @moduledoc """
  The public My Bookings page lists upcoming events to visitors who aren't
  logged in. It must show the event and a guest price, and nothing about
  members or their bookings.
  """
  use Oas.DataCase, async: false

  @query """
  query {
    public_bookings {
      id where address latitude longitude when start_time full price
      attendance_id inserted_by_member_id inserted_at booking_cutoff
    }
  }
  """

  # Members pay 3, everyone else 5. Two or more in the bundle cost 8 in total.
  @lua """
  if user.membership_status == "full_member" then
    return 3
  elseif #user.attending >= 2 then
    return 8
  else
    return 5
  end
  """

  setup do
    {:ok, _} = Oas.TestConfig.update_config(%{credits: true, enable_booking: true}, [:credits, :enable_booking])

    venue =
      %Oas.Trainings.TrainingWhere{}
      |> Oas.Trainings.TrainingWhere.changeset(%{name: "venue #{System.unique_integer()}", credit_amount: 4})
      |> Repo.insert!()

    pricing = Repo.insert!(%Oas.Pricing.Pricing{name: "Bundle"})

    pricing_instance =
      Repo.insert!(%Oas.Pricing.PricingInstance{
        name: "Bundle instance",
        pricing_id: pricing.id,
        blockly_lua: @lua,
        is_active: true
      })

    training = fn attrs ->
      %Oas.Trainings.Training{
        when: Date.add(Date.utc_today(), 7),
        notes: "",
        training_where_id: venue.id,
        is_active: true,
        exempt_membership_count: true,
        disable_warning_emails: true
      }
      |> struct(attrs)
      |> Repo.insert!()
    end

    plain = training.(%{limit: 1})
    bundle1 = training.(%{pricing_instance_id: pricing_instance.id})
    bundle2 = training.(%{pricing_instance_id: pricing_instance.id, when: Date.add(Date.utc_today(), 14)})
    past = training.(%{when: Date.add(Date.utc_today(), -1)})
    inactive = training.(%{is_active: false})

    %{plain: plain, bundle1: bundle1, bundle2: bundle2, past: past, inactive: inactive, venue: venue}
  end

  defp run do
    {:ok, %{data: %{"public_bookings" => bookings}} = result} = Absinthe.run(@query, OasWeb.Schema, context: %{})
    refute Map.has_key?(result, :errors)
    Map.new(bookings, &{&1["id"], &1})
  end

  test "lists upcoming active events with a guest price, without login", ctx do
    bookings = run()

    assert Map.has_key?(bookings, ctx.plain.id)
    refute Map.has_key?(bookings, ctx.past.id)
    refute Map.has_key?(bookings, ctx.inactive.id)

    assert bookings[ctx.plain.id]["where"] == ctx.venue.name
    assert Decimal.equal?(Decimal.new(bookings[ctx.plain.id]["price"]), Decimal.new("4"))
    # A visitor sees the price of booking one event on its own, as a new member
    assert Decimal.equal?(Decimal.new(bookings[ctx.bundle1.id]["price"]), Decimal.new("5"))
    assert Decimal.equal?(Decimal.new(bookings[ctx.bundle2.id]["price"]), Decimal.new("5"))
  end

  test "returns the venue's address and coordinates when set", ctx do
    booking = run()[ctx.plain.id]
    assert booking["address"] == nil
    assert booking["latitude"] == nil
    assert booking["longitude"] == nil

    ctx.venue
    |> Ecto.Changeset.change(address: "1 High Street, Oxford", latitude: 51.752, longitude: -1.2577)
    |> Repo.update!()

    booking = run()[ctx.plain.id]
    assert booking["address"] == "1 High Street, Oxford"
    assert booking["latitude"] == 51.752
    assert booking["longitude"] == -1.2577
  end

  test "shows nothing about members' bookings, but shows when an event is full", ctx do
    member = Oas.MembersFixtures.member_fixture()

    {:ok, _} =
      Oas.Attendance.add_attendance(
        %{member_id: member.id, training_id: ctx.plain.id},
        %{inserted_by_member_id: member.id}
      )

    booking = run()[ctx.plain.id]

    assert booking["full"] == true
    assert booking["attendance_id"] == nil
    assert booking["inserted_by_member_id"] == nil
    assert booking["inserted_at"] == nil
    assert booking["booking_cutoff"] == nil
  end

  test "is empty when booking is turned off" do
    {:ok, _} = Oas.TestConfig.update_config(%{enable_booking: false}, [:enable_booking])

    assert run() == %{}
  end
end
