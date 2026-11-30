import { Box, Button, FormHelperText } from '@mui/material';
import { useState } from 'react';
import { useMutation, gql } from '@apollo/client';
import moment from 'moment';
import { VenueMap } from '../Bookings/VenueMap';
import { canUndo } from '../Bookings/Bookings';
import { UndoButton } from '../Bookings/UndoButton';

// "5 Credits", "1 Credit", "4.50 Credits"
const credits = (amount) => {
  const number = Number.isInteger(amount) ? `${amount}` : amount.toFixed(2);
  return `${number} ${amount === 1 ? "Credit" : "Credits"}`;
}

// The next upcoming training: where it is, when, what it costs the visitor
// and a map of the venue.
export const NextTraining = ({ training, enableBooking, user, userLoading, refetch }) => {
  const loggedOut = !user && userLoading === false;
  const loginUrl = `${process.env.REACT_APP_SERVER_URL}/members/log_in?callback_path=${encodeURIComponent("/")}&callback_domain=public_url`;

  // Books the training, as Attend does on My Bookings
  const [attendMutation, { error, loading }] = useMutation(gql`
    mutation($training_id: Int!) {
      user_add_attendance(training_id: $training_id) {
        success
      }
    }
  `, {
    // The error is shown below the button
    onError: () => {}
  });
  const onAttend = async () => {
    await attendMutation({ variables: { training_id: training.id } });
    refetch();
  }
  const [undoMutation, { error: undoError }] = useMutation(gql`
    mutation($attendance_id: Int!) {
      user_undo_attendance(attendance_id: $attendance_id) {
        success
      }
    }
  `, {
    onError: () => {}
  });
  const onUndo = async () => {
    await undoMutation({ variables: { attendance_id: training.attendance_id } });
    refetch();
  }
  const errors = [...(error?.graphQLErrors || []), ...(undoError?.graphQLErrors || [])].map(({ message }) => message);

  // Re-rendered by the Undo button when its time runs out
  const [state, setState] = useState({ update: 0 });
  const undoUntil = !!user && !!training.attendance_id && canUndo({ user })(training);

  const price = training.price !== null && training.price !== undefined && !isNaN(Number(training.price))
    ? credits(Number(training.price))
    : null;

  return <Box
    component="aside"
    data-testid="next-training"
    sx={{
      borderRadius: 1, overflow: "hidden",
      backgroundColor: "#f1ecfb", boxSizing: "border-box",
      // As tall as the screen, less the page's padding, so the map runs to
      // the bottom of it
      display: "flex", flexDirection: "column", height: "calc(100vh - 32px)"
    }}>
    <Box sx={{ p: 2 }}>
      <Box sx={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "text.secondary" }}>Next training</Box>
      <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: "1.5rem" }}>{training.where}</Box>
      <Box sx={{ mt: 1 }}>
        {moment(training.when).format("dddd D MMMM")}
        {training.start_time && `, ${moment(training.start_time, "HH:mm:ss").format("HH:mm")}`}
      </Box>
      <Box sx={{ mt: 1, display: "flex", alignItems: "center", gap: 2 }}>
        {price && <Box sx={{ fontSize: "1.25rem", fontWeight: "bold" }} data-testid="next-training-price">{price}</Box>}
        {training.attendance_id && !undoUntil && <Box sx={{ color: "success.main" }}>Attending</Box>}
        {undoUntil && <Box sx={{ marginLeft: "auto" }}>
          <UndoButton
            key={training.attendance_id}
            refetch={refetch}
            expires={undoUntil}
            state={state}
            setState={setState}
            onClick={onUndo}
          >Undo</UndoButton>
        </Box>}
        {!training.attendance_id && training.full && <Box sx={{ color: "text.secondary" }}>Full</Box>}
        {enableBooking && !training.attendance_id && !training.full && user && <Button
          onClick={onAttend}
          disabled={loading}
          variant="contained"
          color="success"
          size="small"
          sx={{ marginLeft: "auto" }}>Attend</Button>}
        {enableBooking && !training.full && loggedOut && <Button
          href={loginUrl}
          variant="contained"
          color="success"
          size="small"
          sx={{ marginLeft: "auto" }}>Login / Register</Button>}
      </Box>
      {errors.length > 0 && <FormHelperText error={true} sx={{ textAlign: "right" }}>{errors.join(" ")}</FormHelperText>}
    </Box>
    <Box sx={{ flex: "1 1 auto", minHeight: 250 }}>
      <VenueMap
        name={training.where}
        address={training.address}
        latitude={training.latitude}
        longitude={training.longitude}
        height="100%" />
    </Box>
  </Box>
}
