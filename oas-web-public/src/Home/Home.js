import { Link, useOutletContext } from "react-router-dom"
import { Box } from "@mui/material"
import { NextTraining } from "./NextTraining"
import { useQuery, gql } from "@apollo/client"
import { get } from 'lodash';
import { Fragment } from "react";


export const Home = () => {
  const {data, refetch} = useQuery(gql`
    query {
      public_config_tokens {
        token_expiry_days,
        tokens {
          quantity,
          value
        }
      }
      public_config_config {
        content,
        credits,
        show_next_training
      }
      public_next_training {
        id,
        where,
        address,
        latitude,
        longitude,
        when,
        start_time,
        full,
        price,
        attendance_id,
        inserted_by_member_id,
        inserted_at,
        booking_cutoff,
        commitment
      }
    }
  `, {
    // The price depends on who is logged in
    fetchPolicy: "cache-and-network"
  })
  const [{ enableBooking, user, userLoading }] = useOutletContext();
  const nextTraining = get(data, "public_config_config.show_next_training") && get(data, "public_next_training");

  // The next training sits to the right of the content, each taking half
  // the width, and below it on a narrow page.
  return <Box sx={{ display: "flex", flexWrap: { xs: "wrap", md: "nowrap" }, gap: 3, alignItems: "flex-start" }}>
  <Box sx={{ flex: { xs: "1 1 100%", md: "1 1 0" }, minWidth: 0 }}>
    <h1>Oxfordshire Acro Society</h1>
    <p>This is the virtual home of the Oxfordshire Acro Society.</p>
    <p>If you are joining for the first time, please go to “register” in the menu and sign up. You can come to 3 sessions as a temporary member before you must become a full member, full membership for this season runs until the 31st of October and is 12 GBP. Please register <Link to="/register">here</Link></p>

    <div dangerouslySetInnerHTML={{ __html: get(data, "public_config_config.content", "")}}>
    </div>

    {get(data, "public_config_config.credits") && <p>We run a credit system, Credits are non refundable and expire after {get(data, 'public_config_tokens.token_expiry_days', 'loading')} days, but they can be transferred to other members.</p>}

    {!get(data, "public_config_config.credits") && <p>We run a token system. Participating in indoor jams and trainings cost 1 token per session. {get(data, 'public_config_tokens.tokens', []).map(({ value, quantity }, index) => {
      let start = '';
      if (index !== 0) {
        start = ', '
      }
      if (index == get(data, 'public_config_tokens', []).length - 1) {
        start = ' and ';
      }
      return `${index == 0 ? '' : ', '}${quantity} token${quantity != 1 ? 's' : ''} cost${quantity == 1 ? 's' : ''} ${value * quantity} GBP`
    })}. Tokens are non refundable and expire after {get(data, 'public_config_tokens.token_expiry_days', 'loading')} days, but they can be transferred to other members.</p>}
  </Box>
  {nextTraining && <Box sx={{ flex: { xs: "1 1 100%", md: "1 1 0" }, minWidth: 0, maxWidth: "100%", position: { md: "sticky" }, top: { md: 16 } }}>
    <NextTraining
      training={nextTraining}
      enableBooking={enableBooking}
      user={user}
      userLoading={userLoading}
      refetch={refetch} />
  </Box>}
  </Box>
}
