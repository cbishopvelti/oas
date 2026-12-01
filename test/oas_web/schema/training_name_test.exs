defmodule OasWeb.Schema.TrainingNameTest do
  @moduledoc """
  A training has an optional name (e.g. "Jam", "Christmas party") that can be
  saved via admin mutations and is returned on My Bookings (logged in and
  logged out) and the public Next event query.
  """
  use Oas.DataCase, async: false

  @insert_mutation """
  mutation ($name: String, $when: String!, $training_where: TrainingWhereArg!, $training_tags: [TrainingTagArg]!) {
    insert_training(
      name: $name,
      when: $when,
      training_where: $training_where,
      training_tags: $training_tags,
      is_active: true
    ) {
      id
      name
    }
  }
  """

  @update_mutation """
  mutation ($id: Int!, $name: String, $when: String!, $training_where: TrainingWhereArg!, $training_tags: [TrainingTagArg]!) {
    update_training(
      id: $id,
      name: $name,
      when: $when,
      training_where: $training_where,
      training_tags: $training_tags,
      is_active: true
    ) {
      id
      name
    }
  }
  """

  @training_query """
  query ($id: Int!) {
    training(id: $id) {
      id
      name
    }
  }
  """

  @trainings_query """
  query ($from: String!, $to: String!) {
    trainings(from: $from, to: $to) {
      id
      name
    }
  }
  """

  @bookings_query """
  query {
    public_bookings { id name }
    public_next_training { id name }
  }
  """

  @user_bookings_query """
  query {
    user_bookings { id name }
  }
  """

  @venue_time_mutation """
  mutation ($id: Int, $name: String, $training_where_id: Int!, $day_of_week: Int, $start_time: String!, $recurring: Boolean) {
    training_where_time(
      id: $id,
      name: $name,
      training_where_id: $training_where_id,
      day_of_week: $day_of_week,
      start_time: $start_time,
      recurring: $recurring
    ) {
      id
      name
    }
  }
  """

  @venue_time_query """
  query ($id: Int!, $training_where_id: Int!, $when: String!) {
    training_where_time(id: $id) { id name }
    training_where_time_by_date(training_where_id: $training_where_id, when: $when) { id name }
    training_where(id: $training_where_id) {
      id
      training_where_time { id name }
    }
  }
  """

  setup do
    {:ok, _} =
      Oas.TestConfig.update_config(
        %{credits: true, enable_booking: true, show_next_training: true},
        [:credits, :enable_booking, :show_next_training]
      )

    venue =
      %Oas.Trainings.TrainingWhere{}
      |> Oas.Trainings.TrainingWhere.changeset(%{name: "venue #{System.unique_integer()}", credit_amount: 4})
      |> Repo.insert!()

    %{
      venue: venue,
      when_str: Date.add(Date.utc_today(), 7) |> Date.to_iso8601(),
      admin_ctx: %{current_member: %{is_admin: true, is_reviewer: false}}
    }
  end

  test "insert and update save, trim, and clear the optional name", ctx do
    where_arg = %{"id" => ctx.venue.id, "name" => ctx.venue.name}

    # Insert without name
    {:ok, %{data: %{"insert_training" => unnamed}}} =
      Absinthe.run(@insert_mutation, OasWeb.Schema,
        variables: %{"when" => ctx.when_str, "training_where" => where_arg, "training_tags" => []},
        context: ctx.admin_ctx
      )

    assert unnamed["name"] == nil

    # Insert with whitespace-padded name
    {:ok, %{data: %{"insert_training" => named}}} =
      Absinthe.run(@insert_mutation, OasWeb.Schema,
        variables: %{
          "name" => "  Christmas party  ",
          "when" => ctx.when_str,
          "training_where" => where_arg,
          "training_tags" => []
        },
        context: ctx.admin_ctx
      )

    assert named["name"] == "Christmas party"

    # Query back via training(id:) and trainings(from:, to:)
    {:ok, %{data: %{"training" => fetched}}} =
      Absinthe.run(@training_query, OasWeb.Schema,
        variables: %{"id" => named["id"]},
        context: ctx.admin_ctx
      )

    assert fetched["name"] == "Christmas party"

    {:ok, %{data: %{"trainings" => list}}} =
      Absinthe.run(@trainings_query, OasWeb.Schema,
        variables: %{"from" => ctx.when_str, "to" => ctx.when_str},
        context: ctx.admin_ctx
      )

    list_by_id = Map.new(list, &{&1["id"], &1["name"]})
    assert list_by_id[named["id"]] == "Christmas party"
    assert list_by_id[unnamed["id"]] == nil

    # Update to another name
    {:ok, %{data: %{"update_training" => updated}}} =
      Absinthe.run(@update_mutation, OasWeb.Schema,
        variables: %{
          "id" => named["id"],
          "name" => "Jam",
          "when" => ctx.when_str,
          "training_where" => where_arg,
          "training_tags" => []
        },
        context: ctx.admin_ctx
      )

    assert updated["name"] == "Jam"

    # Clear the name
    {:ok, %{data: %{"update_training" => cleared}}} =
      Absinthe.run(@update_mutation, OasWeb.Schema,
        variables: %{
          "id" => named["id"],
          "name" => nil,
          "when" => ctx.when_str,
          "training_where" => where_arg,
          "training_tags" => []
        },
        context: ctx.admin_ctx
      )

    assert cleared["name"] == nil
    assert Repo.get!(Oas.Trainings.Training, named["id"]).name == nil
  end

  test "rejects a name longer than 255 characters", ctx do
    where_arg = %{"id" => ctx.venue.id, "name" => ctx.venue.name}

    {:ok, %{errors: errors}} =
      Absinthe.run(@insert_mutation, OasWeb.Schema,
        variables: %{
          "name" => String.duplicate("a", 256),
          "when" => ctx.when_str,
          "training_where" => where_arg,
          "training_tags" => []
        },
        context: ctx.admin_ctx
      )

    assert Enum.any?(errors, &(&1[:db_field] == "name"))
  end

  test "exposes name on public_bookings, public_next_training, and user_bookings", ctx do
    member = Oas.MembersFixtures.member_fixture()

    named =
      Repo.insert!(%Oas.Trainings.Training{
        name: "Christmas party",
        when: Date.add(Date.utc_today(), 2),
        notes: "",
        training_where_id: ctx.venue.id,
        is_active: true,
        exempt_membership_count: true,
        disable_warning_emails: true
      })

    unnamed =
      Repo.insert!(%Oas.Trainings.Training{
        name: nil,
        when: Date.add(Date.utc_today(), 5),
        notes: "",
        training_where_id: ctx.venue.id,
        is_active: true,
        exempt_membership_count: true,
        disable_warning_emails: true
      })

    {:ok, %{data: %{"public_bookings" => pub, "public_next_training" => next}}} =
      Absinthe.run(@bookings_query, OasWeb.Schema, context: %{})

    pub_by_id = Map.new(pub, &{&1["id"], &1["name"]})
    assert pub_by_id[named.id] == "Christmas party"
    assert pub_by_id[unnamed.id] == nil
    assert next == %{"id" => named.id, "name" => "Christmas party"}

    {:ok, %{data: %{"user_bookings" => mine}}} =
      Absinthe.run(@user_bookings_query, OasWeb.Schema,
        context: %{current_member: %{member | is_active: true}}
      )

    mine_by_id = Map.new(mine, &{&1["id"], &1["name"]})
    assert mine_by_id[named.id] == "Christmas party"
    assert mine_by_id[unnamed.id] == nil
  end

  test "training_where_time saves, trims, clears name and RecurringServer copies it", ctx do
    when_date = Date.add(Date.utc_today(), 7)
    dow = Date.day_of_week(when_date)

    # Save with whitespace-padded name
    {:ok, %{data: %{"training_where_time" => saved}}} =
      Absinthe.run(@venue_time_mutation, OasWeb.Schema,
        variables: %{
          "name" => "  Jam  ",
          "training_where_id" => ctx.venue.id,
          "day_of_week" => dow,
          "start_time" => "19:00:00",
          "recurring" => false
        },
        context: ctx.admin_ctx
      )

    assert saved["name"] == "Jam"

    # Query back via training_where_time, training_where_time_by_date, and training_where
    {:ok, %{data: data}} =
      Absinthe.run(@venue_time_query, OasWeb.Schema,
        variables: %{
          "id" => saved["id"],
          "training_where_id" => ctx.venue.id,
          "when" => Date.to_iso8601(when_date)
        },
        context: ctx.admin_ctx
      )

    assert data["training_where_time"]["name"] == "Jam"
    assert data["training_where_time_by_date"]["name"] == "Jam"
    assert Enum.any?(data["training_where"]["training_where_time"], &(&1["id"] == saved["id"] and &1["name"] == "Jam"))

    # RecurringServer copies training_where_time.name to the auto-created training
    twt =
      Repo.get!(Oas.Trainings.TrainingWhereTime, saved["id"])
      |> Repo.preload(training_where: [:trainings, :training_deleted])

    {:ok, created} = Oas.Trainings.RecurringServer.maybe_create_event(twt, when_date)
    assert created.name == "Jam"

    # Clearing name sets it back to nil
    {:ok, %{data: %{"training_where_time" => cleared}}} =
      Absinthe.run(@venue_time_mutation, OasWeb.Schema,
        variables: %{
          "id" => saved["id"],
          "name" => nil,
          "training_where_id" => ctx.venue.id,
          "day_of_week" => dow,
          "start_time" => "19:00:00",
          "recurring" => false
        },
        context: ctx.admin_ctx
      )

    assert cleared["name"] == nil
    assert Repo.get!(Oas.Trainings.TrainingWhereTime, saved["id"]).name == nil

    # Wait for the async :rerun cast from the training_where_time mutation to finish
    # before the SQLite sandbox connection closes.
    :sys.get_state(Oas.Trainings.RecurringServer)
  end
end
