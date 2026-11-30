import { FormControl, TextField, Box, Button, Stack, IconButton, Tabs, Tab, Link as MuiLink } from "@mui/material";
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import ShareIcon from '@mui/icons-material/Share';
import QRCode from 'react-qr-code';
import { useEffect, useRef, useState } from "react";
import { get, has } from 'lodash';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const hasValue = (value) => value !== null && value !== undefined && `${value}`.trim() !== "";

// "" or null -> null, a number in range -> that number, anything else -> NaN
export const parseCoordinate = (value, max) => {
  if (!hasValue(value)) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= max ? number : NaN;
}

const roundCoordinate = (value) => Number(value.toFixed(6));

// { lat, lng } when both coordinates are valid, otherwise null
const validPosition = (latitude, longitude) => {
  const lat = parseCoordinate(latitude, 90);
  const lng = parseCoordinate(longitude, 180);
  return lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng) ?
    { lat: roundCoordinate(lat), lng: roundCoordinate(lng) } :
    null;
}
const samePosition = (a, b) => !!a && !!b && a.lat === b.lat && a.lng === b.lng;

// The address on one line, as the maps search for it
const addressQuery = (address) => address.split(/\s*\n\s*/).map((line) => line.trim().replace(/,$/, "")).filter(Boolean).join(", ");

// What the Google map is centred on: the pin when there is one, otherwise the address.
const mapQuery = ({ address, latitude, longitude }) => {
  const position = validPosition(latitude, longitude);
  if (position) {
    return `${position.lat},${position.lng}`;
  }
  return hasValue(address) ? addressQuery(address) : null;
}

// Waits for typing to stop so the map isn't reloaded on every key press
const useDebounced = (value, delay) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);
  return debounced;
}

// Where OpenStreetMap thinks an address is: { lat, lng }, or null when it has no idea
const addressLookups = new Map();
const lookupAddress = (address) => {
  if (!addressLookups.has(address)) {
    const lookup = fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(address)}`)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then((results) => results.length ? validPosition(results[0].lat, results[0].lon) : null)
      .catch(() => {
        // Not remembered, so the next look at this address tries again
        addressLookups.delete(address);
        return null;
      });
    addressLookups.set(address, lookup);
  }
  return addressLookups.get(address);
}

const PIN_SIZE = 48;
// The tip of the pin, not its middle, marks the spot
const PIN_TIP = [PIN_SIZE / 2, PIN_SIZE * 22 / 24];
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${PIN_SIZE}" height="${PIN_SIZE}"
  style="display: block; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5));">
  <path fill="#d32f2f" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
  <circle fill="#fff" cx="12" cy="9" r="2.5"/>
</svg>`;

const START_VIEW = { center: { lat: 54, lng: -2.5 }, zoom: 5 };
const PIN_ZOOM = 17;

// Centres the map on the pin. `moving` marks this as the page moving the map, not the admin.
const showPosition = ({ map, marker, moving }, target) => {
  moving.current = true;
  map.current.setView(target, Math.max(map.current.getZoom(), PIN_ZOOM), { animate: false });
  moving.current = false;
  if (marker.current) {
    marker.current.setLatLng(target).addTo(map.current);
  }
}

// The OpenStreetMap map. Viewing, it shows the pin where the venue is. Editing, the pin stays in
// the middle while the map moves under it, and onMove gets the position under the pin each time
// the map stops.
const OsmMap = ({ address, latitude, longitude, editing, onMove }) => {
  const container = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  // The position the map and the form last agreed on, so neither echoes the other
  const agreed = useRef(null);
  // True while this component moves the map itself, which is not the admin placing the pin
  const moving = useRef(false);
  const refs = useRef({ map, marker, moving }).current;
  const callbacks = useRef({});
  callbacks.current = { onMove };
  const [notFound, setNotFound] = useState(false);

  const position = validPosition(latitude, longitude);
  const lat = position?.lat;
  const lng = position?.lng;
  const lookup = useDebounced(position || !hasValue(address) ? null : addressQuery(address), 700);

  useEffect(() => {
    const element = container.current;
    // Zooming keeps the middle in place while editing, so it never shifts the pin
    const zoom = editing ? "center" : true;
    map.current = L.map(element, {
      ...START_VIEW,
      scrollWheelZoom: zoom,
      doubleClickZoom: zoom,
      touchZoom: zoom,
      boxZoom: !editing
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map.current);

    if (editing) {
      // Zooming is around the middle, so it leaves the pin where it is: not a move
      let zoomed = false;
      map.current.on("zoomstart", () => {
        zoomed = true;
      });
      map.current.on("moveend", () => {
        if (zoomed) {
          zoomed = false;
          return;
        }
        if (moving.current) {
          return;
        }
        const center = map.current.getCenter().wrap();
        const now = { lat: roundCoordinate(center.lat), lng: roundCoordinate(center.lng) };
        if (samePosition(now, agreed.current)) {
          return;
        }
        agreed.current = now;
        callbacks.current.onMove(now.lat, now.lng);
      });
    } else {
      marker.current = L.marker(START_VIEW.center, {
        icon: L.divIcon({ html: PIN_SVG, className: "", iconSize: [PIN_SIZE, PIN_SIZE], iconAnchor: PIN_TIP }),
        interactive: false,
        keyboard: false
      });
    }

    // Full screen and window resizes change the size of the map
    const resized = new ResizeObserver(() => {
      if (!map.current) {
        return;
      }
      moving.current = true;
      map.current.invalidateSize({ animate: false });
      moving.current = false;
    });
    resized.observe(element);

    return () => {
      resized.disconnect();
      map.current.remove();
      map.current = null;
      marker.current = null;
      agreed.current = null;
    }
  }, [editing]);

  // The pin position from the form: on load, and when typed into the boxes
  useEffect(() => {
    if (lat === undefined || lng === undefined) {
      marker.current && marker.current.remove();
      agreed.current = null;
      return;
    }
    const target = { lat, lng };
    if (samePosition(target, agreed.current)) {
      return;
    }
    agreed.current = target;
    setNotFound(false);
    showPosition(refs, target);
  }, [lat, lng, editing, refs]);

  // No pin yet: start from where OpenStreetMap finds the address
  useEffect(() => {
    if (!lookup) {
      setNotFound(false);
      return;
    }
    let stale = false;
    lookupAddress(lookup).then((found) => {
      if (stale || !map.current || agreed.current) {
        return;
      }
      setNotFound(!found);
      if (!found) {
        return;
      }
      showPosition(refs, found);
      if (editing) {
        // The pin now sits on the address, so that is its position
        agreed.current = found;
        callbacks.current.onMove(found.lat, found.lng);
      }
    });
    return () => {
      stale = true;
    }
  }, [lookup, editing, refs]);

  return <>
    <div ref={container} data-testid="venue-osm-map" style={{ width: "100%", height: "100%" }} />
    {editing && <div
      data-testid="venue-centre-pin"
      style={{
        position: "absolute", left: "50%", top: "50%",
        marginLeft: -PIN_TIP[0], marginTop: -PIN_TIP[1],
        zIndex: 1000, pointerEvents: "none"
      }}
      dangerouslySetInnerHTML={{ __html: PIN_SVG }} />}
    {notFound && <div style={{
      position: "absolute", left: 8, bottom: 24, zIndex: 1000,
      padding: "4px 8px", backgroundColor: "#fff", color: "#333", borderRadius: 4,
      boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)"
    }}>
      {editing ?
        "OpenStreetMap couldn't find this address. Move the map to the venue." :
        "OpenStreetMap couldn't find this address."}
    </div>}
  </>
}

const copyText = async (text) => {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Older browsers, and pages not served over https
  const input = document.createElement("textarea");
  input.value = text;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  try {
    if (!document.execCommand("copy")) {
      throw new Error("copy failed");
    }
  } finally {
    document.body.removeChild(input);
  }
}

const CopyAddress = ({ address }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timeout = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);

  const onClick = async () => {
    try {
      await copyText(address);
      setCopied(true);
    } catch (error) {
      console.error("Could not copy the address", error);
    }
  }

  return <IconButton
    size="small"
    title={copied ? "Copied" : `Copy address: ${address}`}
    aria-label={copied ? "Address copied" : "Copy address"}
    onClick={onClick}>
    {copied ? <CheckIcon fontSize="small" color="success" /> : <ContentCopyIcon fontSize="small" />}
  </IconButton>
}

// Google's own card sits in the top left of its map, about 150px tall. The map
// is made that much taller and moved up, so the card is cut off above the top
// edge and ours shows in its place. The bottom edge, with Google's logo and
// terms, stays where it is.
const GOOGLE_CARD_HEIGHT = 160;
const MAP_ZOOM = 16;

// The embedded Google map for a query. Cutting Google's card off the top
// leaves the middle of Google's map above the middle of ours, so when the pin
// has coordinates the map is centred that far north of it, which puts the pin
// back in the middle.
const googleEmbedUrl = (query, position) => {
  let url = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${MAP_ZOOM}&output=embed`;
  if (position) {
    const degreesPerPixel = 360 / (256 * 2 ** MAP_ZOOM) * Math.cos(position.lat * Math.PI / 180);
    const centre = position.lat + GOOGLE_CARD_HEIGHT / 2 * degreesPerPixel;
    url += `&ll=${centre.toFixed(6)},${position.lng}`;
  }
  return url;
}

const NARROW_MAP = "@container (max-width: 700px)";

// The venue's name and address, with a copy button, in the top left of the
// Google map, as on the public bookings page. It stands in for Google's own
// card, which can't be changed and for a pin placed by coordinates only says
// "Place info couldn't load".
const PlaceCard = ({ name, address, query }) => {
  const [qrOpen, setQrOpen] = useState(false);
  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  const oneLine = hasValue(address) ? addressQuery(address) : "";

  const share = () => {
    // Rejects when the share sheet is closed, which is fine
    navigator.share({ title: name, text: [name, oneLine].filter(Boolean).join(", "), url }).catch(() => {});
  }

  return <Box sx={{
    position: "absolute", top: 10, left: 10, zIndex: 1001,
    width: 300, boxSizing: "border-box",
    maxHeight: "calc(100% - 20px)", overflowY: "auto",
    p: 1.5, backgroundColor: "#fff", color: "#222", borderRadius: "2px",
    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.3)",
    // On a narrow map the card would sit on top of the pin, so it goes above the map instead
    [NARROW_MAP]: {
      position: "static", width: "auto", maxHeight: "none", flex: "none",
      boxShadow: "none", pl: 0, pr: 7
    }
  }} data-testid="venue-place-card">
    {hasValue(name) && <Box sx={{ fontWeight: "bold" }}>{name}</Box>}
    {oneLine && <Stack direction="row" spacing={0.5} sx={{ alignItems: "flex-start" }}>
      <Box sx={{ flex: 1, fontSize: "0.875rem", py: "5px", whiteSpace: "pre-line" }}>{address.trim()}</Box>
      <CopyAddress address={oneLine} />
    </Stack>}
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      <MuiLink
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        sx={{ flex: 1, fontSize: "0.875rem" }}>Open in Google Maps</MuiLink>
      {/* Only browsers with a share sheet, which is most phones and few desktops */}
      {typeof navigator.share === "function" && <IconButton
        size="small"
        title="Share"
        aria-label="Share"
        onClick={share}>
        <ShareIcon fontSize="small" />
      </IconButton>}
      <IconButton
        size="small"
        title={qrOpen ? "Hide QR code" : "Send to phone"}
        aria-label={qrOpen ? "Hide QR code" : "Send to phone"}
        aria-expanded={qrOpen}
        color={qrOpen ? "primary" : "default"}
        onClick={() => setQrOpen(!qrOpen)}>
        <QrCode2Icon fontSize="small" />
      </IconButton>
    </Stack>
    {qrOpen && <Box sx={{ mt: 1, textAlign: "center" }} data-testid="venue-qr">
      <QRCode value={url} size={160} />
    </Box>}
  </Box>
}

const MAP_TAB_KEY = "oas-venue-map";
const rememberedTab = () => {
  try {
    return window.localStorage.getItem(MAP_TAB_KEY) === "osm" ? "osm" : "google";
  } catch (error) {
    return "google";
  }
}

// The venue map, with a tab for Google Maps and one for OpenStreetMap. The pin is placed on the
// OpenStreetMap one (the Google map can't report where it was moved to), so editing opens that tab.
export const VenueMap = ({ name, address, latitude, longitude, editing, onMove }) => {
  const query = useDebounced(mapQuery({ address, latitude, longitude }), 700);
  // The pin the Google map is showing, when it is placed by coordinates
  const position = query ? validPosition(...query.split(",")) : null;
  const frame = useRef(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [chosenTab, setChosenTab] = useState(rememberedTab);
  // While editing: the tab picked since editing began, which starts on OpenStreetMap
  const [editingTab, setEditingTab] = useState("osm");
  const tab = editing ? editingTab : chosenTab;

  useEffect(() => {
    setEditingTab("osm");
  }, [editing]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setFullscreen(!!frame.current && document.fullscreenElement === frame.current);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  if (!query && !editing) {
    return null;
  }

  const changeTab = (event, value) => {
    if (editing) {
      setEditingTab(value);
      return;
    }
    setChosenTab(value);
    try {
      window.localStorage.setItem(MAP_TAB_KEY, value);
    } catch (error) {
      // Only a convenience
    }
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (frame.current?.requestFullscreen) {
      frame.current.requestFullscreen().catch(() => {});
    }
  }

  return <Box>
    <Box ref={frame} sx={{
      display: "flex", flexDirection: "column",
      height: fullscreen ? "100%" : 400, backgroundColor: "background.paper"
    }}>
      <Tabs value={tab} onChange={changeTab} aria-label="Map">
        <Tab value="google" label="Google Maps" />
        <Tab value="osm" label="OpenStreetMap" />
      </Tabs>
      <Box sx={{
        position: "relative", flex: 1, minHeight: 0,
        display: "flex", flexDirection: "column", containerType: "inline-size"
      }}>
        {tab === "osm" && <OsmMap
          address={address} latitude={latitude} longitude={longitude}
          editing={!!editing} onMove={onMove} />}
        {tab === "google" && query && <>
          <PlaceCard name={name} address={address} query={query} />
          <Box sx={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden" }}>
            <iframe
              title="Venue map"
              src={googleEmbedUrl(query, position)}
              style={{
                border: 0, display: "block", position: "absolute", left: 0,
                top: -GOOGLE_CARD_HEIGHT, width: "100%", height: `calc(100% + ${GOOGLE_CARD_HEIGHT}px)`
              }}
              loading="lazy"
              referrerPolicy="no-referrer"
              allowFullScreen />
          </Box>
        </>}
        {tab === "google" && !query && <Box sx={{ p: 2 }}>
          No pin yet. Place it on the OpenStreetMap tab.
        </Box>}
        {document.fullscreenEnabled && <IconButton
          title={fullscreen ? "Exit full screen" : "Full screen"}
          aria-label={fullscreen ? "Exit full screen" : "Full screen"}
          onClick={toggleFullscreen}
          sx={{
            position: "absolute", top: 8, right: 8, zIndex: 1002,
            backgroundColor: "#fff", color: "#333", boxShadow: 2,
            "&:hover": { backgroundColor: "#eee" }
          }}>
          {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
        </IconButton>}
      </Box>
    </Box>
    {query && <MuiLink
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`}
      target="_blank"
      rel="noreferrer">Open in Google Maps</MuiLink>}
  </Box>
}

// Address, map and pin position for a venue. `saved` is the venue as last loaded from the server.
export const VenueLocation = ({ formData, setFormData, errors, saved }) => {
  // While editing: the pin position from before, which Cancel puts back
  const [editing, setEditing] = useState(null);

  const address = get(formData, "address") || "";
  const latitude = get(formData, "latitude");
  const longitude = get(formData, "longitude");
  const hasPin = hasValue(latitude) || hasValue(longitude);

  const savedId = get(saved, "id");
  const saveCount = get(formData, "saveCount");
  useEffect(() => {
    setEditing(null);
  }, [savedId, saveCount])

  const setValues = (values) => setFormData((formData) => ({ ...formData, ...values }));

  const cancelEditing = () => {
    setValues(editing);
    setEditing(null);
  }

  const onCoordinate = (key) => (event) => {
    // Google Maps copies a position as "51.752, -1.2577", so a paste of that fills both boxes
    const pair = event.target.value.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (pair) {
      setValues({ latitude: pair[1], longitude: pair[2] });
      return;
    }
    setValues({ [key]: event.target.value });
  }

  const latitudeInvalid = Number.isNaN(parseCoordinate(latitude, 90));
  const longitudeInvalid = Number.isNaN(parseCoordinate(longitude, 180));

  const pinUnchanged = `${latitude ?? ""}` === `${get(saved, "latitude") ?? ""}` &&
    `${longitude ?? ""}` === `${get(saved, "longitude") ?? ""}`;
  const addressChanged = address.trim() !== (get(saved, "address") || "");

  let pinText = "No address or pin set.";
  if (hasPin) {
    pinText = `Pin at ${latitude ?? ""}, ${longitude ?? ""}.`;
    if (!editing && addressChanged && pinUnchanged && hasValue(address)) {
      pinText += " Saving the new address moves the pin to it.";
    }
  } else if (hasValue(address)) {
    pinText = "Pin placed from the address.";
  }
  if (editing) {
    pinText = `Move the OpenStreetMap map to put the pin on the venue.${hasPin ? ` ${pinText}` : ""}`;
  }

  return <>
    <FormControl fullWidth sx={{ m: 2 }}>
      <TextField
        id="address"
        label="Address"
        multiline
        minRows={3}
        value={address}
        onChange={(event) => setValues({ address: event.target.value })}
        InputLabelProps={{
          shrink: true,
        }}
        error={has(errors, "address")}
        helperText={get(errors, "address", []).join(" ")}
        />
    </FormControl>

    {(hasValue(address) || hasPin || editing) && <Box sx={{ m: 2, width: "100%" }}>
      <VenueMap name={get(formData, "name")} address={address} latitude={latitude} longitude={longitude}
        editing={!!editing}
        onMove={(latitude, longitude) => setValues({ latitude, longitude })} />

      <Stack direction="row" spacing={2} sx={{ mt: 1, alignItems: "center", flexWrap: "wrap" }}>
        <span>{pinText}</span>
        {!editing && <Button
          onClick={() => setEditing({ latitude: latitude ?? null, longitude: longitude ?? null })}>Edit pin</Button>}
        {editing && <Button
          title="Keep this pin position. Save the venue to store it."
          onClick={() => setEditing(null)}>Done</Button>}
        {editing && <Button
          color="inherit"
          title="Put the pin back where it was"
          onClick={cancelEditing}>Cancel</Button>}
        {hasPin && !editing && <Button
          title="Remove the pin position, so the pin is placed from the address again"
          onClick={() => setValues({ latitude: null, longitude: null })}>Reset pin to address</Button>}
      </Stack>

      {(editing || latitudeInvalid || longitudeInvalid || has(errors, "latitude") || has(errors, "longitude")) &&
        <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
          <TextField
            id="latitude"
            label="Latitude"
            value={latitude ?? ""}
            onChange={onCoordinate("latitude")}
            InputLabelProps={{
              shrink: true,
            }}
            error={latitudeInvalid || has(errors, "latitude")}
            helperText={latitudeInvalid ?
              "Must be a number between -90 and 90" :
              get(errors, "latitude", ["You can paste a position copied from Google Maps here"]).join(" ")}
            />
          <TextField
            id="longitude"
            label="Longitude"
            value={longitude ?? ""}
            onChange={onCoordinate("longitude")}
            InputLabelProps={{
              shrink: true,
            }}
            error={longitudeInvalid || has(errors, "longitude")}
            helperText={longitudeInvalid ?
              "Must be a number between -180 and 180" :
              get(errors, "longitude", []).join(" ")}
            />
        </Stack>}
    </Box>}
  </>
}
