import { Box, Button, FormHelperText, Link, Stack } from '@mui/material';
import { useState } from 'react';
import { useMutation, gql } from '@apollo/client';
import moment from 'moment';
import { VenueMap, mapQuery, mapUrl, addressLine, CopyAddress, MapQrCode, ShareMap } from '../Bookings/VenueMap';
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

  // A venue with neither an address nor a pin has no map
  const query = mapQuery(training);
  const hasMap = !!query;
  const address = addressLine(training.address);

  return <Box
    component="aside"
    data-testid="next-training"
    sx={{
      borderRadius: 1, overflow: "hidden",
      backgroundColor: "#f1ecfb", boxSizing: "border-box",
      // With a map: as tall as the screen, less the page's padding, so the
      // map runs to the bottom of it. Without: only as tall as its contents.
      display: "flex", flexDirection: "column", height: hasMap ? "calc(100vh - 32px)" : "auto"
    }}>
    <Box sx={{ p: 2 }}>
      <Box sx={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "text.secondary" }}>Next event</Box>
      {/* The venue name, linked to Google Maps, with the copy, QR code and
          share buttons, as on My Bookings */}
      <Stack direction="row" spacing={0.5} sx={{
        alignItems: "center", mt: 0.5, flexWrap: "wrap",
        // The icons are drawn on a 24px grid. At the small 20px size, in
        // mid grey, their fine lines fall between pixels and look blurred.
        "& .MuiSvgIcon-root": { fontSize: 24 },
        "& .MuiIconButton-root": { color: "text.primary" }
      }}>
        <Box component="h2" sx={{ m: 0, mr: 0.5, fontSize: "1.5rem" }}>
          {hasMap ? <Link
            href={mapUrl(query)}
            target="_blank"
            rel="noopener noreferrer"
            color="inherit"
            underline="hover"
            title={address || "Open in Google Maps"}>{training.where}</Link> : training.where}
        </Box>
        {hasMap && address && <CopyAddress address={address} />}
        {hasMap && <MapQrCode name={training.where} query={query} />}
        {hasMap && <ShareMap name={training.where} address={address} query={query} />}
      </Stack>
      <Box sx={{ mt: 1 }}>
        {moment(training.when).format("dddd D MMMM")}
        {training.start_time && `, ${moment(training.start_time, "HH:mm:ss").format("HH:mm")}`}
      </Box>
      <Box sx={{ mt: 1, display: "flex", alignItems: "center", gap: 2 }}>
        {price && <Box sx={{ fontSize: "1.25rem", fontWeight: "bold" }} data-testid="next-training-price">{price}</Box>}
        {training.attendance_id && !undoUntil && <Button disabled={true} color="success" sx={{ marginLeft: "auto" }}>Attending</Button>}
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
        {!training.attendance_id && training.full && <Button disabled={true} sx={{ marginLeft: "auto" }}>Full</Button>}
        {enableBooking && !training.attendance_id && !training.full && user && <Button
          onClick={onAttend}
          disabled={loading}
          color="success"
          sx={{ marginLeft: "auto" }}>Attend</Button>}
        {enableBooking && !training.full && loggedOut && <Button
          href={loginUrl}
          color="success"
          sx={{ marginLeft: "auto" }}>Login / Register</Button>}
      </Box>
      {errors.length > 0 && <FormHelperText error={true} sx={{ textAlign: "right" }}>{errors.join(" ")}</FormHelperText>}
    </Box>
    {hasMap && <Box sx={{ flex: "1 1 auto", minHeight: 250 }}>
      <VenueMap
        name={training.where}
        address={training.address}
        latitude={training.latitude}
        longitude={training.longitude}
        height="100%" />
    </Box>}
  </Box>
}
