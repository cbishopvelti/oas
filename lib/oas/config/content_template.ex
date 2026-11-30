import Ecto.Query, only: [from: 2]

defmodule Oas.Config.ContentTemplate do
  @moduledoc """
  Placeholders for the home page content (Config > Content in the admin).

  A placeholder is written `{{ name }}` (spaces optional) and is replaced with
  a value read from the database when the public site asks for the content.
  Values are HTML escaped. A name that isn't in `variables/0` is left as
  typed, so a typo is visible on the page.

  `regular_days` lists the days of the week that any venue has a recurring
  time on. `regular_days_billed` and `regular_days_non_billed` split that
  list by whether the venue has a billing type.

  The membership placeholders describe the membership period that contains
  today, or the next one to start if there is none, or failing that the one
  that ended most recently. They are blank when there are no membership
  periods at all.
  """

  @day_names ~w(Monday Tuesday Wednesday Thursday Friday Saturday Sunday)
  @placeholder ~r/\{\{\s*([a-z_]+)\s*\}\}/

  @doc """
  The placeholders, in the order the admin shows them, each with its
  current value.
  """
  def variables(today \\ Date.utc_today()) do
    config = from(cc in Oas.Config.Config, limit: 1) |> Oas.Repo.one()
    period = membership_period(today)
    recurring_days = recurring_days()

    [
      %{
        name: "society_name",
        description: "Name of the society",
        value: to_text(config && config.name)
      },
      %{
        name: "temporary_trainings",
        description: "Sessions someone can come to as a temporary member",
        value: to_text(config && config.temporary_trainings)
      },
      %{
        name: "credit_expiry_days",
        description: "Days until bought credits expire",
        value: to_text(config && config.token_expiry_days)
      },
      %{
        name: "regular_days",
        description: "Days of the week with a recurring event",
        value: format_days(for {day, _} <- recurring_days, do: day)
      },
      %{
        name: "regular_days_billed",
        description: "Recurring days at venues that have a billing type",
        value: format_days(for {day, true} <- recurring_days, do: day)
      },
      %{
        name: "regular_days_non_billed",
        description: "Recurring days at venues with no billing type, such as a park",
        value: format_days(for {day, false} <- recurring_days, do: day)
      },
      %{
        name: "membership_name",
        description: "Name of the membership period",
        value: to_text(period && period.name)
      },
      %{
        name: "membership_fee",
        description: "Cost of full membership",
        value: format_amount(period && period.value)
      },
      %{
        name: "membership_start",
        description: "First day of the membership period",
        value: format_day(period && period.from)
      },
      %{
        name: "membership_end",
        description: "Last day of the membership period",
        value: format_day(period && period.to)
      },
      %{
        name: "membership_end_year",
        description: "Year the membership period ends",
        value: to_text(period && period.to && period.to.year)
      }
    ]
  end

  @doc "Replaces the placeholders in `content`."
  def render(content, today \\ Date.utc_today())
  def render(nil, _today), do: nil

  def render(content, today) do
    if String.contains?(content, "{{") do
      values = Map.new(variables(today), fn %{name: name, value: value} -> {name, value} end)

      Regex.replace(@placeholder, content, fn whole, name ->
        case Map.fetch(values, name) do
          {:ok, value} -> value |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()
          :error -> whole
        end
      end)
    else
      content
    end
  end

  defp membership_period(today) do
    current =
      from(mp in Oas.Members.MembershipPeriod,
        where: mp.from <= ^today and ^today <= mp.to,
        order_by: [asc: mp.from, asc: mp.id],
        limit: 1
      )
      |> Oas.Repo.one()

    upcoming =
      current ||
        from(mp in Oas.Members.MembershipPeriod,
          where: mp.from > ^today,
          order_by: [asc: mp.from, asc: mp.id],
          limit: 1
        )
        |> Oas.Repo.one()

    # Nothing running or coming up: the one that ended last, so the page
    # isn't left with gaps until the next period is added.
    upcoming ||
      from(mp in Oas.Members.MembershipPeriod,
        where: mp.to < ^today,
        order_by: [desc: mp.to, desc: mp.id],
        limit: 1
      )
      |> Oas.Repo.one()
  end

  # The days venues have a recurring time on, as {day_of_week, billed?}
  # pairs. A venue is billed when it has a billing type, so a hired hall is
  # and a park isn't.
  defp recurring_days() do
    from(twt in Oas.Trainings.TrainingWhereTime,
      inner_join: tw in assoc(twt, :training_where),
      where: twt.recurring == true and not is_nil(twt.day_of_week),
      distinct: true,
      select: {twt.day_of_week, not is_nil(tw.billing_type)}
    )
    |> Oas.Repo.all()
  end

  # Monday first: "Tuesday, Thursday & Sunday"
  defp format_days(days) do
    days
    |> Enum.filter(&(&1 in 1..7))
    |> Enum.uniq()
    |> Enum.sort()
    |> Enum.map(&Enum.at(@day_names, &1 - 1))
    |> join_list()
  end

  defp join_list([]), do: ""
  defp join_list([one]), do: one
  defp join_list(items) do
    {last, rest} = List.pop_at(items, -1)
    Enum.join(rest, ", ") <> " & " <> last
  end

  defp to_text(nil), do: ""
  defp to_text(value), do: to_string(value)

  # 12.00 -> "12", 12.50 -> "12.50"
  defp format_amount(nil), do: ""

  defp format_amount(%Decimal{} = amount) do
    if Decimal.equal?(amount, Decimal.round(amount, 0)) do
      amount |> Decimal.round(0) |> Decimal.to_string(:normal)
    else
      amount |> Decimal.round(2) |> Decimal.to_string(:normal)
    end
  end

  # ~D[2027-10-31] -> "31st of October"
  defp format_day(nil), do: ""

  defp format_day(%Date{} = date) do
    "#{date.day}#{ordinal(date.day)} of #{Calendar.strftime(date, "%B")}"
  end

  defp ordinal(day) when day in [11, 12, 13], do: "th"

  defp ordinal(day) do
    case rem(day, 10) do
      1 -> "st"
      2 -> "nd"
      3 -> "rd"
      _ -> "th"
    end
  end
end
