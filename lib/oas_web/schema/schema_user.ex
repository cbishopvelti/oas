import Ecto.Query, only: [from: 2]
defmodule OasWeb.Schema.SchemaUser do
  use Absinthe.Schema.Notation

  object :user do
    field :id, :integer
    field :name, :string
    field :email, :string
    field :is_admin, :boolean
    field :is_reviewer, :boolean
    field :logout_link, :string
    field :membership_status, :member_status
  end

  object :user_bookings do
    field :id, :integer
    field :name, :string
    field :where, :string
    # The venue's optional location, so the page can link to a map
    field :address, :string
    field :latitude, :float
    field :longitude, :float
    field :when, :string
    field :start_time, :string
    # When the event ends, if it has an end time
    field :end_time, :string
    # The moment the event starts (UTC), when it has a start time
    field :starts_at, :string
    field :booking_cutoff, :string
    field :attendance_id, :integer
    field :inserted_by_member_id, :integer
    field :inserted_at, :string
    field :commitment, :boolean
    field :full, :boolean
    field :price, :string
  end

  object :user_queries do
    field :user, :user do
      resolve fn _, _, conn ->
        %{context: context} = conn

        {:ok, %{
          id: Map.get(context, :current_member, %{}) |> Map.get(:id),
          name: Map.get(context, :current_member, %{}) |> Map.get(:name),
          email: Map.get(context, :current_member, %{}) |> Map.get(:email),
          is_admin: Map.get(context, :current_member, %{}) |> Map.get(:is_admin),
          is_reviewer: Map.get(context, :current_member, %{}) |> Map.get(:is_reviewer),
          membership_status: Oas.Attendance.check_membership(Map.get(context, :current_member, %{})) |> elem(1),
          logout_link: Map.get(context, :logout_link, %{})
        }}
      end
    end

    # Upcoming events for a visitor who isn't logged in. Only the event
    # itself is returned (where, when, time, full, guest price): nothing about
    # members or their bookings.
    field :public_bookings, list_of(:user_bookings) do
      resolve fn _, _, _ ->
        config = from(c in Oas.Config.Config, select: c) |> Oas.Repo.one

        case config.enable_booking do
          true ->
            {:ok, public_trainings() |> Enum.map(&public_booking/1)}
          _ ->
            {:ok, []}
        end
      end
    end

    # The next upcoming event, for the home page. Returns nothing unless
    # "Show next training on home page" is on in the config. The price is the
    # logged in member's own, as on My Bookings, and otherwise what a new
    # member would pay.
    field :public_next_training, :user_bookings do
      resolve fn _, _, %{context: context} ->
        config = from(c in Oas.Config.Config, select: c) |> Oas.Repo.one

        case config.show_next_training do
          true ->
            next = public_trainings()
            |> Enum.map(fn {training, count} -> {training, count, public_start_time(training)} end)
            # Today's events drop out once their start time has passed
            |> Enum.reject(fn {training, _count, start_time} ->
              Oas.Trainings.TrainingWhereTime.started?(training, start_time)
            end)
            |> Enum.min_by(fn {training, _count, start_time} ->
              # Events with no start time sort as the first of their day
              {Date.to_erl(training.when), Time.to_erl(start_time || ~T[00:00:00]), training.id}
            end, fn -> nil end)

            case next do
              nil -> {:ok, nil}
              {training, count, _start_time} ->
                booking = public_booking({training, count})

                case Map.get(context, :current_member) do
                  %{is_active: true} = member -> {:ok, Map.merge(booking, member_booking(training, member))}
                  _ -> {:ok, booking}
                end
            end
          _ ->
            {:ok, nil}
        end
      end
    end

    field :user_bookings, list_of(:user_bookings) do
      resolve fn _, _, %{context: %{current_member: member}} ->

        attendance_counts =
          from a in Oas.Trainings.Attendance,
            group_by: a.training_id,
            select: %{training_id: a.training_id, count: count(a.id)}

        result = from(trai in Oas.Trainings.Training,
          left_join: atte in assoc(trai, :attendance), on: atte.training_id == trai.id and atte.member_id == ^member.id,
          left_join: memb in assoc(atte, :member),
          left_join: ac in subquery(attendance_counts), on: ac.training_id == trai.id,
          preload: [:pricing_instance, training_where: [:training_where_time], attendance: {atte, [:credit, member: memb]}],
          where: trai.when >= ^Date.utc_today() and
          trai.is_active == true and
          (memb.id == ^member.id or is_nil(memb.id)),
          order_by: [asc: trai.when, desc: trai.id],

          select: {trai, coalesce(ac.count, 0)}
        ) |> Oas.Repo.all
        |> Enum.map(fn {booking, limit} ->
          training_where_time = Oas.Trainings.TrainingWhereTime.find_training_where_time(booking, booking.training_where.training_where_time)

          %{
            id: Map.get(booking, :id),
            name: Map.get(booking, :name),
            where: Map.get(booking, :training_where) |> Map.get(:name),
            address: booking.training_where.address,
            latitude: booking.training_where.latitude,
            longitude: booking.training_where.longitude,
            when: Map.get(booking, :when),
            start_time: booking.start_time || Map.get(training_where_time || %{}, :start_time, nil),
            end_time: public_end_time(booking),
            booking_cutoff: Oas.Trainings.TrainingWhereTime.get_booking_cutoff(Map.get(booking, :attendance, []) |> List.first() |> case do
              nil -> nil
              x -> Map.get(x, :inserted_at)
            end, booking, training_where_time),
            attendance_id: Map.get(booking, :attendance, [])
              |> List.first
              |> case do
                nil -> nil
                x -> Map.get(x, :id)
              end,
            inserted_by_member_id: Map.get(booking, :attendance, [])
              |> List.first
              |> case do
                nil -> nil
                x -> Map.get(x, :inserted_by_member_id)
              end,
            inserted_at: Map.get(booking, :attendance, [])
              |> List.first
              |> case do
                nil -> nil
                x -> Map.get(x, :inserted_at)
              end,
            commitment: Map.get(booking, :commitment, nil),
            full: case Map.get(booking, :limit) do
              nil -> false
              tr_limit -> limit >= tr_limit
            end,
            price: case booking do
              # Already attending, so show the amount paid.
              %{attendance: [%{ credit: %{amount: amount} }]} ->
                Decimal.abs(amount)
              # Not attending, to calculate the price
              booking ->
                case Oas.Pricing.CalcAttendance.calculate_price(booking, member, distribution_mode: :remaining) do
                  # The rule is broken, so show no price. Booking returns the error.
                  {:error, _} -> nil
                  [{_training, amount} | _] -> Decimal.to_string(amount)
                end
            end

          }
        end)

        {:ok, result}
      end
    end
  end

  object :user_mutations do
    field :user_add_attendance, :success do
      arg :training_id, non_null(:integer)
      resolve fn _, %{training_id: training_id}, %{context: %{current_member: %{id: member_id}}} ->
        config = from(c in Oas.Config.Config, select: c) |> Oas.Repo.one

        case config.enable_booking do
          true ->
            try do
              case Oas.Repo.get!(Oas.Trainings.Training, training_id).is_active do
                true ->
                  Oas.Attendance.add_attendance(
                    %{training_id: training_id, member_id: member_id},
                    %{inserted_by_member_id: member_id}
                  )
                false ->
                  {:error, "This event isn't active"}
              end
            catch
              error -> error
            end
          _ -> {:error, "Booking feature is not enabled"}
        end
      end
    end

    field :user_undo_attendance, :success do
      arg :attendance_id, non_null(:integer)
      resolve fn _, %{attendance_id: attendance_id}, %{context: %{current_member: %{id: member_id}}} ->
        config = from(c in Oas.Config.Config, select: c) |> Oas.Repo.one
        case config.enable_booking do
          true ->
            result = from(atte in Oas.Trainings.Attendance,
              join: trai in assoc(atte, :training),
              preload: [training: [training_where: [:training_where_time]]],
              where: atte.id == ^attendance_id and
                atte.inserted_by_member_id == ^member_id and atte.member_id == ^member_id
                and trai.when >= ^Oas.Trainings.TrainingWhereTime.local_today()
            ) |> Oas.Repo.one

            case result do
              nil -> {:error, "Unable to undo"}
              %{id: id, training: training} ->
                training_where_time = Oas.Trainings.TrainingWhereTime.find_training_where_time(
                  training,
                  training.training_where.training_where_time
                )

                if Oas.Trainings.TrainingWhereTime.can_undo?(result, training, training_where_time) do
                  # A failed delete is rolled back, so the booking still stands: say so
                  case Oas.Attendance.delete_attendance(%{attendance_id: id}) do
                    {:ok, _} ->
                      {:ok, %{
                        success: true,
                        attendance_id: id,
                        training_id: result.training_id,
                        member_id: member_id
                      }}
                    {:error, %Ecto.Changeset{}} = error ->
                      OasWeb.Schema.SchemaUtils.handle_error(error)
                    {:error, reason} when is_binary(reason) ->
                      {:error, reason}
                    {:error, _} ->
                      {:error, "Unable to undo, please try again"}
                  end
                else
                  {:error, "Unable to undo due to being past the booking cutoff of over 1 minute"}
                end
            end
          _ -> {:error, "Booking feature is not enabled"}
        end

      end
    end
  end

  object :user_subscriptions do
    field :user_attendance_attendance, :success do
      config fn _args, context ->
        topic = context |> Map.get(:context) |> Map.get(:current_member) |> Map.get(:id)

        {:ok, topic: [topic, "global"]}
      end

      trigger [
        :user_add_attendance, :user_undo_attendance,
        :add_attendance, :delete_attendance
      ], topic: fn attendance ->
        attendance.member_id
      end
    end
  end


  # Upcoming active events with how many are attending each, soonest first
  defp public_trainings do
    attendance_counts =
      from a in Oas.Trainings.Attendance,
        group_by: a.training_id,
        select: %{training_id: a.training_id, count: count(a.id)}

    from(trai in Oas.Trainings.Training,
      left_join: ac in subquery(attendance_counts), on: ac.training_id == trai.id,
      preload: [:pricing_instance, training_where: [:training_where_time]],
      where: trai.when >= ^Date.utc_today() and trai.is_active == true,
      order_by: [asc: trai.when, desc: trai.id],
      select: {trai, coalesce(ac.count, 0)}
    ) |> Oas.Repo.all
  end

  # An event's own start time, or the one its venue has for that day
  defp public_start_time(training) do
    training_where_time = Oas.Trainings.TrainingWhereTime.find_training_where_time(training, training.training_where.training_where_time)

    training.start_time || Map.get(training_where_time || %{}, :start_time, nil)
  end

  # An event's own end time, or the venue's for that day when the event
  # takes its start time from the venue too
  defp public_end_time(%{end_time: end_time}) when not is_nil(end_time), do: end_time
  defp public_end_time(%{start_time: start_time}) when not is_nil(start_time), do: nil
  defp public_end_time(training) do
    training_where_time = Oas.Trainings.TrainingWhereTime.find_training_where_time(training, training.training_where.training_where_time)

    Map.get(training_where_time || %{}, :end_time, nil)
  end

  # A member's own price for an event, and their booking of it if they have
  # one: the amount they paid when attending, otherwise what booking it
  # would cost them.
  defp member_booking(training, member) do
    attendance = from(a in Oas.Trainings.Attendance,
      preload: [:credit],
      where: a.training_id == ^training.id and a.member_id == ^member.id,
      limit: 1
    ) |> Oas.Repo.one

    price = case attendance do
      %{credit: %{amount: amount}} ->
        Decimal.abs(amount) |> Decimal.to_string()
      _ ->
        case Oas.Pricing.CalcAttendance.calculate_price(training, member, distribution_mode: :remaining) do
          {:error, _} -> nil
          [{_training, amount} | _] -> Decimal.to_string(amount)
        end
    end

    training_where_time = Oas.Trainings.TrainingWhereTime.find_training_where_time(training, training.training_where.training_where_time)

    # What the page needs to offer Undo, as on My Bookings
    %{
      price: price,
      attendance_id: attendance && attendance.id,
      inserted_by_member_id: attendance && attendance.inserted_by_member_id,
      inserted_at: attendance && attendance.inserted_at,
      booking_cutoff: Oas.Trainings.TrainingWhereTime.get_booking_cutoff(attendance && attendance.inserted_at, training, training_where_time)
    }
  end

  # What a visitor who isn't logged in may see of an event: the event itself
  # and the price a new member would pay, nothing about members or bookings.
  defp public_booking({training, count}) do
    %{
      id: training.id,
      name: training.name,
      where: training.training_where.name,
      address: training.training_where.address,
      latitude: training.training_where.latitude,
      longitude: training.training_where.longitude,
      when: training.when,
      start_time: public_start_time(training),
      end_time: public_end_time(training),
      starts_at: case Oas.Trainings.TrainingWhereTime.starts_at(training, public_start_time(training)) do
        nil -> nil
        starts_at -> DateTime.to_iso8601(starts_at)
      end,
      commitment: training.commitment,
      full: case training.limit do
        nil -> false
        tr_limit -> count >= tr_limit
      end,
      price: case Oas.Pricing.CalcAttendance.guest_price(training) do
        {:ok, amount} -> Decimal.to_string(amount)
        {:error, _} -> nil
      end
    }
  end
end
