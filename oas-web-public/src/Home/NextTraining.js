import { Box, Button } from '@mui/material';
import { Link } from 'react-router-dom';
import moment from 'moment';
import { VenueMap } from '../Bookings/VenueMap';

// The next upcoming training: where it is, when, what it costs the visitor
// and a map of the venue.
export const NextTraining = ({ training, enableBooking }) => {
  const price = training.price !== null && training.price !== undefined && !isNaN(Number(training.price))
    ? `£${Number(training.price).toFixed(2)}`
    : null;

  return <Box
    component="aside"
    data-testid="next-training"
    sx={{
      border: "1px solid rgba(0, 0, 0, 0.12)", borderRadius: 1, overflow: "hidden",
      backgroundColor: "#fff"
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
        {training.attendance_id && <Box sx={{ color: "success.main" }}>Attending</Box>}
        {!training.attendance_id && training.full && <Box sx={{ color: "text.secondary" }}>Full</Box>}
        {enableBooking && !training.attendance_id && !training.full && <Button
          component={Link}
          to="/bookings"
          variant="contained"
          color="success"
          size="small"
          sx={{ marginLeft: "auto" }}>Book</Button>}
      </Box>
    </Box>
    <VenueMap
      name={training.where}
      address={training.address}
      latitude={training.latitude}
      longitude={training.longitude} />
  </Box>
}
