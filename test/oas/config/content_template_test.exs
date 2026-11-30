defmodule Oas.Config.ContentTemplateTest do
  use Oas.DataCase

  alias Oas.Config.ContentTemplate

  @today ~D[2027-03-10]

  setup do
    {:ok, _} =
      Oas.TestConfig.update_config(
        %{temporary_trainings: 3, token_expiry_days: 365, name: "Acro <Soc>"},
        [:temporary_trainings, :token_expiry_days, :name]
      )

    :ok
  end

  defp period(attrs) do
    struct!(Oas.Members.MembershipPeriod, attrs) |> Oas.Repo.insert!()
  end

  test "fills placeholders from the config and the current membership period" do
    period(%{name: "Last season", from: ~D[2025-11-01], to: ~D[2026-10-31], value: Decimal.new("10.00")})
    period(%{name: "This season", from: ~D[2026-11-01], to: ~D[2027-10-31], value: Decimal.new("12.00")})
    period(%{name: "Next season", from: ~D[2027-11-01], to: ~D[2028-10-31], value: Decimal.new("14.00")})

    content =
      "<p>{{temporary_trainings}} sessions, until the {{ membership_end }} {{ membership_end_year }}, " <>
        "costs {{ membership_fee }} Credits ({{membership_name}}, from the {{ membership_start }}, " <>
        "expire after {{ credit_expiry_days }} days).</p>"

    assert ContentTemplate.render(content, @today) ==
             "<p>3 sessions, until the 31st of October 2027, costs 12 Credits " <>
               "(This season, from the 1st of November, expire after 365 days).</p>"
  end

  test "uses the next membership period when none is running" do
    period(%{name: "Next season", from: ~D[2027-04-02], to: ~D[2028-04-23], value: Decimal.new("12.50")})

    assert ContentTemplate.render("{{ membership_fee }} until the {{ membership_end }}", @today) ==
             "12.50 until the 23rd of April"
  end

  test "uses the membership period that ended last when none is running or coming up" do
    period(%{name: "Older", from: ~D[2024-11-01], to: ~D[2025-10-31], value: Decimal.new("10")})
    period(%{name: "Last season", from: ~D[2025-11-01], to: ~D[2026-10-31], value: Decimal.new("12")})

    assert ContentTemplate.render("{{ membership_fee }} until the {{ membership_end }} {{ membership_end_year }}", @today) ==
             "12 until the 31st of October 2026"
  end

  test "membership placeholders are blank without a membership period" do
    assert ContentTemplate.render("[{{ membership_fee }}{{ membership_end }}]", @today) == "[]"
  end

  test "escapes values and leaves unknown placeholders and other HTML alone" do
    assert ContentTemplate.render("<b>{{ society_name }}</b> {{ nope }} {{ }}", @today) ==
             "<b>Acro &lt;Soc&gt;</b> {{ nope }} {{ }}"
  end

  describe "regular_days" do
    defp venue_time(venue, attrs) do
      struct!(Oas.Trainings.TrainingWhereTime, Map.merge(%{training_where_id: venue.id, start_time: ~T[19:00:00]}, attrs))
      |> Oas.Repo.insert!()
    end

    defp venue(name) do
      %Oas.Trainings.TrainingWhere{name: name, credit_amount: Decimal.new("1")} |> Oas.Repo.insert!()
    end

    test "lists the recurring days of every venue once, Monday first" do
      hall = venue("Hall")
      gym = venue("Gym")
      venue_time(hall, %{day_of_week: 7, recurring: true})
      venue_time(hall, %{day_of_week: 2, recurring: true})
      venue_time(gym, %{day_of_week: 4, recurring: true})
      venue_time(gym, %{day_of_week: 2, recurring: true})
      # Not recurring, and a time for any day
      venue_time(hall, %{day_of_week: 5, recurring: false})
      venue_time(gym, %{day_of_week: nil, recurring: false})

      assert ContentTemplate.render("our {{ regular_days }} sessions", @today) ==
               "our Tuesday, Thursday &amp; Sunday sessions"
    end

    test "billed and non billed venues have their own lists" do
      hall = venue("Hall")
      {:ok, hall} =
        hall
        |> Oas.Trainings.TrainingWhere.changeset(%{billing_type: :fixed, billing_config: %{fixed: "40"}})
        |> Oas.Repo.update()
      park = venue("Park")
      venue_time(hall, %{day_of_week: 7, recurring: true})
      venue_time(hall, %{day_of_week: 2, recurring: true})
      venue_time(park, %{day_of_week: 6, recurring: true})
      venue_time(park, %{day_of_week: 2, recurring: true})

      assert ContentTemplate.render(
               "{{ regular_days_billed }} | {{ regular_days_non_billed }} | {{ regular_days }}",
               @today
             ) == "Tuesday &amp; Sunday | Tuesday &amp; Saturday | Tuesday, Saturday &amp; Sunday"
    end

    test "two days, one day and none" do
      hall = venue("Hall")
      assert ContentTemplate.render("[{{ regular_days }}]", @today) == "[]"

      venue_time(hall, %{day_of_week: 3, recurring: true})
      assert ContentTemplate.render("{{ regular_days }}", @today) == "Wednesday"

      venue_time(hall, %{day_of_week: 1, recurring: true})
      assert ContentTemplate.render("{{ regular_days }}", @today) == "Monday &amp; Wednesday"
    end
  end

  test "nil content stays nil" do
    assert ContentTemplate.render(nil, @today) == nil
  end

  test "the public site gets rendered content, the admin gets it as typed" do
    {:ok, _} = Oas.TestConfig.update_config(%{content: "<p>{{ temporary_trainings }}</p>"}, [:content])

    assert {:ok, %{data: %{"public_config_config" => %{"content" => "<p>3</p>"}}}} =
             Absinthe.run("{ public_config_config { content } }", OasWeb.Schema)

    assert {:ok, %{data: data}} =
             Absinthe.run(
               "{ config_config { content } config_content_variables { name description value } }",
               OasWeb.Schema,
               context: %{current_member: %{is_admin: true, is_reviewer: false}}
             )

    assert data["config_config"]["content"] == "<p>{{ temporary_trainings }}</p>"

    assert %{"value" => "3"} =
             Enum.find(data["config_content_variables"], &(&1["name"] == "temporary_trainings"))
  end

  test "the placeholder list is admin only" do
    assert {:ok, %{errors: [_ | _]}} =
             Absinthe.run("{ config_content_variables { name } }", OasWeb.Schema)
  end
end
