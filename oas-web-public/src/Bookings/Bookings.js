import { useState, useRef, Fragment } from 'react';
import {
  Box, TableContainer, Table, TableHead,
  TableBody, TableCell, TableRow, Button,
  FormHelperText, Link, IconButton, Collapse, Stack
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import { useQuery, gql, useMutation, useSubscription } from '@apollo/client';
import { has, get } from 'lodash';
import moment from 'moment';
import { useOutletContext, redirect, useNavigate } from 'react-router-dom';
import { UndoButton } from './UndoButton';
import { timeRange } from './timeRange';
import { CreditWarning } from './CreditWarning';
import { parseErrors } from '../Members/MembershipForm';
import { VenueMap, CopyAddress, MapQrCode, ShareMap, mapQuery, mapUrl, addressLine } from './VenueMap';

// When the member's booking can be undone until, or false
export const canUndo = ({
  user
}) => (booking) => {
  if (booking.inserted_by_member_id !== user.id) {
    return false;
  }
  if (!booking.attendance_id) {
    return false;
  }

  if (
    !booking.commitment && booking.booking_cutoff
  ) {
    if (moment().isBefore(booking.booking_cutoff)) {
      return moment(booking.booking_cutoff)
    }
  }

  // inserted_at is a naive UTC timestamp from the server, so parse it as UTC
  const insertedAt = moment.utc(booking.inserted_at).local();
  if (
    (insertedAt.isSame(booking.when, 'day') || booking.commitment) &&
    moment().isBefore(insertedAt.clone().add(60, 'seconds'))
  ) {
    return insertedAt.clone().add(60, 'seconds')
  }


  return false;
}

// The venue name, linked to Google Maps when it has an address or a pin, with
// buttons to copy the address and to show the map in the row below.
const Where = ({ training, open, onToggle, indent }) => {
  const query = mapQuery(training);
  const address = addressLine(training.address);

  if (!query) {
    // Keeps the names lined up when other rows have a chevron
    return indent ? <Box sx={{ pl: "38px" }}>{training.where}</Box> : training.where;
  }
  return <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
    <IconButton
      size="small"
      title={open ? "Hide map" : "Show map"}
      aria-label={open ? "Hide map" : "Show map"}
      aria-expanded={open}
      sx={{ color: "text.primary" }}
      onClick={onToggle}>
      {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
    </IconButton>
    <Link
      href={mapUrl(query)}
      target="_blank"
      rel="noopener noreferrer"
      title={address || "Open in Google Maps"}>{training.where}</Link>
    {address && <CopyAddress address={address} />}
    <MapQrCode name={training.where} query={query} />
    <ShareMap name={training.where} address={address} query={query} />
  </Stack>
}

export const Bookings = () => {
  const [state, setState] = useState({
    update: 0
  })
  // Ids of the events whose map is showing
  const [mapOpen, setMapOpen] = useState({});
  const [{ user, userLoading }] = useOutletContext();

  const navigate = useNavigate();


  const loggedOut = !user && userLoading === false;
  const loginUrl = `${process.env.REACT_APP_SERVER_URL}/members/log_in?callback_path=${encodeURIComponent("/bookings")}&callback_domain=public_url`;

  // Upcoming trainings for a visitor who isn't logged in
  const { data: publicData } = useQuery(gql`
    query {
      public_bookings {
        id,
        name,
        where,
        address,
        latitude,
        longitude,
        when,
        start_time,
        end_time,
        full,
        price
      }
    }
  `, {
    skip: !loggedOut
  });

  // List of upcoming trainings
  const {data: userData, refetch} = useQuery(gql`
    query {
      user_bookings {
        id,
        name,
        where,
        address,
        latitude,
        longitude,
        when,
        start_time,
        end_time,
        booking_cutoff,
        attendance_id,
        inserted_by_member_id,
        inserted_at,
        commitment,
        full,
        price
      }
    }
  `, {
    skip: !user,
    nextFetchPolicy: "cache-and-network",
    refetchWritePolicy: "merge"
  });
  const data = loggedOut
    ? { user_bookings: get(publicData, "public_bookings") }
    : userData;

  const {data: subData} = useSubscription(gql`subscription {
    user_attendance_attendance {
      success
    }
  }`, {
    skip: !user,
    onData({ data }) {
      refetch()
    }
  })

  const [attendMutation, {error}] = useMutation(gql`
    mutation($training_id: Int!) {
      user_add_attendance(training_id: $training_id) {
        success
      }
    }
  `, {
    onError: () => {
      refetch()
    }
  })
  const onAttend = (training_id) => async (event) => {
    await attendMutation({
      variables: {
        training_id: training_id
      }
    })
    refetch();
  }
  const errors = parseErrors(error?.graphQLErrors || []);

  const [undoMutation] = useMutation(gql`
    mutation($attendance_id: Int!) {
      user_undo_attendance(attendance_id: $attendance_id) {
        success
      }
    }
  `)
  const undo = (attendance_id) => async(event) => {
    await undoMutation({
      variables: {
        attendance_id
      }
    })
    refetch();
  }



  const bookings = get(data, "user_bookings", []) || [];
  const showWhat = bookings.some((training) => Boolean(training.name && training.name.trim()));
  const colWidth = showWhat ? `${100 / 6}%` : "20%";

  return <Box className="" sx={{}}>
    <h2>My Bookings</h2>
    <CreditWarning watch={ get(data, "user_bookings") } />
    {(!has(data, "user_bookings.length") || bookings.length == 0) && <p>No upcoming events</p>}
    {(has(data, "user_bookings.length") && bookings.length != 0) && <TableContainer><Table>
      <TableHead>
        <TableRow>
          {showWhat && <TableCell>What</TableCell>}
          <TableCell>Where</TableCell>
          <TableCell>When</TableCell>
          <TableCell>Time</TableCell>
          <TableCell>Price</TableCell>
          <TableCell>Actions</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {bookings.map((training, i) => {
          const query = mapQuery(training);
          const open = !!query && !!mapOpen[training.id];
          return <Fragment key={training.id}>
          <TableRow sx={{tableLayout: "fixed", width: "100%", ...(query ? {"& > td": {borderBottom: "unset"}} : {})}}>
            {showWhat && <TableCell sx={{width: colWidth}}>{training.name || ""}</TableCell>}
            <TableCell sx={{width: colWidth}}>
              <Where
                training={training}
                open={open}
                indent={bookings.some((training) => mapQuery(training))}
                onToggle={() => setMapOpen((mapOpen) => ({...mapOpen, [training.id]: !mapOpen[training.id]}))} />
            </TableCell>
            <TableCell sx={{width: colWidth}}>{training.when}</TableCell>
            <TableCell sx={{ width: colWidth }}>{timeRange(training)}</TableCell>
            <TableCell sx={{width: colWidth}}>{training.price}</TableCell>
            <TableCell sx={{width: colWidth}}>
              {loggedOut && !training.full && <Button href={loginUrl} color="success" sx={{width: "100%"}}>Login / Register</Button>}
              {loggedOut && training.full && <Button disabled={true} sx={{width: "100%"}}>Full</Button>}
              {user && !training.attendance_id && !training.full && <Button onClick={onAttend(training.id)} color="success" sx={{width: "100%"}}>Attend</Button>}
              {user && canUndo({user})(training) && <UndoButton
                refetch={refetch}
                expires={canUndo({user})(training)}
                state={state}
                setState={setState}
                onClick={undo(training.attendance_id)}
              >Undo</UndoButton>}
              {training.attendance_id && user && !canUndo({ user })(training) && <Button disabled={true} sx={{ width: "100%" }} color="success">Attending</Button>}
              {
                !(user && canUndo({ user })(training)) &&
                !training.attendance_id && user && !canUndo({ user })(training) &&
                training.full &&
                <Button disabled={true} sx={{width: "100%"}}>Full</Button>
              }
              {has(errors, `limit-${training.id}`) && <FormHelperText error={true}>{get(errors, `limit-${training.id}`, []).join(" ")}</FormHelperText>}
            </TableCell>
          </TableRow>
          {query && <TableRow>
            <TableCell colSpan={showWhat ? 6 : 5} sx={{py: 0}}>
              <Collapse in={open} timeout="auto" unmountOnExit>
                <Box sx={{py: 2}}>
                  <VenueMap
                    name={training.where}
                    address={training.address}
                    latitude={training.latitude}
                    longitude={training.longitude} />
                </Box>
              </Collapse>
            </TableCell>
          </TableRow>}
          </Fragment>
        })}
      </TableBody>
    </Table></TableContainer>}
  </Box>
}
