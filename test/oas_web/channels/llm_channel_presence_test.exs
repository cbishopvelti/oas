defmodule OasWeb.Channels.LlmChannelPresenceTest do
  use ExUnit.Case, async: true

  alias OasWeb.Channels.LlmChannelPresence

  test "presence_empty broadcast can be sent to channel sockets" do
    topic = "llm_presence_test:#{System.unique_integer([:positive])}"

    # Subscribe the way a joined channel does (fastlane), so the payload is
    # serialized. A nil payload makes the serializer raise and crashes the
    # presence shard.
    :ok =
      Phoenix.PubSub.subscribe(Oas.PubSub, topic,
        metadata: {:fastlane, self(), Phoenix.Socket.V2.JSONSerializer, []}
      )

    assert {:ok, %{}} =
             LlmChannelPresence.handle_metas(topic, %{joins: %{}, leaves: %{}}, %{}, %{})

    assert_receive {:socket_push, :text, encoded}
    assert [nil, nil, ^topic, "presence_empty", %{}] =
             encoded |> IO.iodata_to_binary() |> Jason.decode!()
  end
end
