defmodule OasWeb.Schema.PublicNextTrainingTest do
  @moduledoc """
  The public home page can show the next upcoming event, when "Show next
  training on home page" is on in the config.
  """
  use Oas.DataCase, async: false

  @query """
  query {
    public_next_training {
      id where address latitude longitude when start_time end_time starts_at full price
      attendance_id inserted_by_member_id inserted_at booking_cutoff
    }
    public_config_config { show_next_training }
  }
  """

  @save """
  mutation($content: String!, $bacs: String!, $show_next_training: Boolean) {
    save_config_content(content: $content, bacs: $bacs, show_next_training: $show_next_training) {
      show_next_training
    }
  }
  """

  setup do
    {:ok, _} = Oas.TestConfig.update_config(%{show_next_training: true}, [:show_next_training])

    venue =
      %Oas.Trainings.TrainingWhere{}
      |> Oas.Trainings.TrainingWhere.changeset(%{
        name: "venue #{System.unique_integer()}",
        credit_amount: 4,
        address: "1 High Street, Oxford",
        latitude: 51.752,
        longitude: -1.2577
      })
      |> Repo.insert!()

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

    %{venue: venue, training: training}
  end

  defp run do
    {:ok, %{data: data} = result} = Absinthe.run(@query, OasWeb.Schema, context: %{})
    refute Map.has_key?(result, :errors)
    data
  end

  test "returns the soonest upcoming active event, without login", ctx do
    _later = ctx.training.(%{when: Date.add(Date.utc_today(), 14)})
    evening = ctx.training.(%{when: Date.add(Date.utc_today(), 3), start_time: ~T[19:00:00]})
    morning = ctx.training.(%{when: Date.add(Date.utc_today(), 3), start_time: ~T[10:00:00]})
    _past = ctx.training.(%{when: Date.add(Date.utc_today(), -1)})
    _inactive = ctx.training.(%{when: Date.add(Date.utc_today(), 1), is_active: false})

    data = run()
    next = data["public_next_training"]

    assert data["public_config_config"]["show_next_training"] == true
    assert next["id"] == morning.id
    refute next["id"] == evening.id
    assert next["where"] == ctx.venue.name
    assert next["address"] == "1 High Street, Oxford"
    assert next["latitude"] == 51.752
    assert next["longitude"] == -1.2577
    assert next["start_time"] == "10:00:00"
    assert next["full"] == false
    # The price a new member would pay
    assert Decimal.equal?(Decimal.new(next["price"]), Decimal.new("4"))
    assert next["attendance_id"] == nil
    assert next["inserted_by_member_id"] == nil
  end

  # Members pay 3, everyone else 5
  @lua """
  if user.membership_status == "full_member" then
    return 3
  else
    return 5
  end
  """

  test "shows a logged in member their own price, and what they paid once booked", ctx do
    {:ok, _} = Oas.TestConfig.update_config(%{credits: true, enable_booking: true}, [:credits, :enable_booking])
    pricing = Repo.insert!(%Oas.Pricing.Pricing{name: "Rule"})

    pricing_instance =
      Repo.insert!(%Oas.Pricing.PricingInstance{
        name: "Rule instance",
        pricing_id: pricing.id,
        blockly_lua: @lua,
        is_active: true
      })

    training = ctx.training.(%{pricing_instance_id: pricing_instance.id})

    member = Oas.MembersFixtures.member_fixture()
    period = Repo.insert!(%Oas.Members.MembershipPeriod{
      name: "period #{System.unique_integer()}",
      from: Date.add(Date.utc_today(), -30),
      to: Date.add(Date.utc_today(), 300),
      value: Decimal.new("12")
    })
    Repo.insert!(%Oas.Members.Membership{member_id: member.id, membership_period_id: period.id})

    as_member = fn ->
      {:ok, %{data: data} = result} =
        Absinthe.run(@query, OasWeb.Schema, context: %{current_member: %{member | is_active: true}})
      refute Map.has_key?(result, :errors)
      data["public_next_training"]
    end

    # Not logged in: the new member price
    assert Decimal.equal?(Decimal.new(run()["public_next_training"]["price"]), Decimal.new("5"))

    next = as_member.()
    assert next["id"] == training.id
    assert Decimal.equal?(Decimal.new(next["price"]), Decimal.new("3"))
    assert next["attendance_id"] == nil

    {:ok, _} =
      Oas.Attendance.add_attendance(
        %{member_id: member.id, training_id: training.id},
        %{inserted_by_member_id: member.id}
      )

    next = as_member.()
    assert Decimal.equal?(Decimal.new(next["price"]), Decimal.new("3"))
    assert next["attendance_id"] != nil
    # Enough to offer Undo, as My Bookings does
    assert next["inserted_by_member_id"] == member.id
    assert next["inserted_at"] != nil
    assert next["booking_cutoff"] != nil
    # Nobody else is told about the booking
    public = run()["public_next_training"]
    assert public["attendance_id"] == nil
    assert public["inserted_by_member_id"] == nil
    assert public["inserted_at"] == nil
  end

  test "skips today's events once their start time has passed", ctx do
    today = Oas.Trainings.TrainingWhereTime.local_today()
    _started = ctx.training.(%{when: today, start_time: ~T[00:00:00]})
    upcoming = ctx.training.(%{when: Date.add(today, 2), start_time: ~T[19:00:00]})

    next = run()["public_next_training"]
    assert next["id"] == upcoming.id
    # The page uses this to move on when the event starts. 19:00 in London in winter or summer.
    {:ok, starts_at, 0} = DateTime.from_iso8601(next["starts_at"])
    assert DateTime.shift_zone!(starts_at, "Europe/London") |> DateTime.to_time() == ~T[19:00:00]
    assert DateTime.shift_zone!(starts_at, "Europe/London") |> DateTime.to_date() == Date.add(today, 2)

    # An event today with no start time stays all day
    untimed = ctx.training.(%{when: today})
    next = run()["public_next_training"]
    assert next["id"] == untimed.id
    assert next["starts_at"] == nil
  end

  test "an event has started once its local start time has passed" do
    alias Oas.Trainings.TrainingWhereTime
    # British Summer Time: 19:00 in London is 18:00 UTC
    training = %Oas.Trainings.Training{when: ~D[2026-07-01]}

    refute TrainingWhereTime.started?(training, ~T[19:00:00], ~U[2026-07-01 17:59:00Z])
    assert TrainingWhereTime.started?(training, ~T[19:00:00], ~U[2026-07-01 18:01:00Z])
    refute TrainingWhereTime.started?(training, nil, ~U[2026-07-02 18:01:00Z])
  end

  test "does not depend on booking being turned on", ctx do
    {:ok, _} = Oas.TestConfig.update_config(%{enable_booking: false}, [:enable_booking])
    training = ctx.training.(%{})

    assert run()["public_next_training"]["id"] == training.id
  end

  test "is empty when there is no upcoming event", ctx do
    ctx.training.(%{when: Date.add(Date.utc_today(), -1)})

    assert run()["public_next_training"] == nil
  end

  test "is empty when the setting is off", ctx do
    {:ok, _} = Oas.TestConfig.update_config(%{show_next_training: false}, [:show_next_training])
    ctx.training.(%{})

    data = run()
    assert data["public_next_training"] == nil
    assert data["public_config_config"]["show_next_training"] == false
  end

  test "the content config saves the setting, and leaves it alone when not given" do
    admin = %{current_member: %{is_admin: true, is_active: true}}
    save = fn variables ->
      {:ok, result} = Absinthe.run(@save, OasWeb.Schema, variables: Map.merge(%{"content" => "c", "bacs" => "b"}, variables), context: admin)
      refute Map.has_key?(result, :errors)
      result.data["save_config_content"]["show_next_training"]
    end

    assert save.(%{"show_next_training" => false}) == false
    assert save.(%{"show_next_training" => true}) == true
    assert save.(%{}) == true
  end

  test "gives the event's end time, or the venue's when the event takes its times from the venue", ctx do
    own = ctx.training.(%{when: Date.add(Date.utc_today(), 3), start_time: ~T[18:30:00], end_time: ~T[20:30:00]})
    next = run()["public_next_training"]
    assert next["id"] == own.id
    assert next["start_time"] == "18:30:00"
    assert next["end_time"] == "20:30:00"

    Repo.delete!(own)
    when_ = Date.add(Date.utc_today(), 3)
    %Oas.Trainings.TrainingWhereTime{
      training_where_id: ctx.venue.id,
      day_of_week: Date.day_of_week(when_),
      start_time: ~T[19:00:00],
      end_time: ~T[21:00:00]
    } |> Repo.insert!()
    from_venue = ctx.training.(%{when: when_})
    next = run()["public_next_training"]
    assert next["id"] == from_venue.id
    assert next["start_time"] == "19:00:00"
    assert next["end_time"] == "21:00:00"

    # An event with its own start time but no end time shows no end time
    Repo.delete!(from_venue)
    no_end = ctx.training.(%{when: when_, start_time: ~T[17:00:00]})
    next = run()["public_next_training"]
    assert next["id"] == no_end.id
    assert next["end_time"] == nil
  end
end
