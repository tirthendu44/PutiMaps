import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from "react-leaflet";

import L from "leaflet";

import destinationMarker from "../assets/PinLocation.gif";
import userMarker from "../assets/putiLocator.png";
import userMarker2 from "../assets/user.png";

const searchLocationIcon = new L.Icon({
  iconUrl: destinationMarker,
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40],
});

const defaultuserLocationIcon =
  new L.Icon({
    iconUrl: userMarker2,
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40],
  });

function getDistance(
  lat1,
  lon1,
  lat2,
  lon2
) {
  const R = 6371000;

  const dLat =
    ((lat2 - lat1) * Math.PI) /
    180;

  const dLon =
    ((lon2 - lon1) * Math.PI) /
    180;

  const a =
    Math.sin(dLat / 2) *
      Math.sin(dLat / 2) +
    Math.cos(
      (lat1 * Math.PI) / 180
    ) *
      Math.cos(
        (lat2 * Math.PI) / 180
      ) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  return (
    R *
    2 *
    Math.atan2(
      Math.sqrt(a),
      Math.sqrt(1 - a)
    )
  );
}

function ChangeView({
  center,
  showRoute,
  navigationMode,
}) {
  const map = useMap();

  useEffect(() => {
    if (
      !showRoute &&
      !navigationMode
    ) {
      map.flyTo(center, 15, {
        duration: 1.5,
      });
    }
  }, [
    center,
    map,
    showRoute,
    navigationMode,
  ]);

  return null;
}

function FitBounds({ routeCoords }) {
  const map = useMap();

  useEffect(() => {
    if (routeCoords.length > 0) {
      map.fitBounds(routeCoords, {
        padding: [120, 120],
      });
    }
  }, [routeCoords, map]);

  return null;
}

function NavigationFollow({
  userLocation,
  navigationMode,
}) {
  const map = useMap();

  useEffect(() => {
    if (
      !navigationMode ||
      !userLocation
    ) {
      return;
    }

    map.flyTo(
      [
        Number(userLocation.lat),
        Number(userLocation.lon),
      ],
      18,
      {
        animate: true,
        duration: 1,
      }
    );
  }, [
    navigationMode,
    userLocation,
    map,
  ]);

  return null;
}

function MapView({
  searchedLocation,
  userLocation,
  showRoute,
  navigationMode,
  heading,
  offRouteSound,
}) {
  const [routeCoords, setRouteCoords] =
    useState([]);

  const audioRef = useRef(null);

  // How many off-route events have happened in the current navigation session
  const offRouteCountRef = useRef(0);

  // Timer that cuts the warning sound short for the first two off-route events
  const clipTimeoutRef = useRef(null);

  const [
    hasPlayedWarning,
    setHasPlayedWarning,
  ] = useState(false);

  const userLocationIcon =
    useMemo(
      () =>
        new L.DivIcon({
          html: `
            <img
              src="${userMarker}"
              style="
                width:50px;
                height:50px;
                transform: rotate(${
                  heading || 0
                }deg);
                transform-origin:center center;
                transition:transform .25s ease;
              "
            />
          `,
          className: "",
          iconSize: [50, 50],
          iconAnchor: [25, 25],
        }),
      [heading]
    );

  const center = searchedLocation
    ? [
        Number(searchedLocation.lat),
        Number(searchedLocation.lon),
      ]
    : userLocation
    ? [
        Number(userLocation.lat),
        Number(userLocation.lon),
      ]
    : [22.5726, 88.3639];

  useEffect(() => {
    if (offRouteSound) {
      audioRef.current =
        new Audio(offRouteSound);
    }
  }, [offRouteSound]);

  // Start counting off-route events from zero for each navigation session
  useEffect(() => {
    if (!navigationMode) {
      offRouteCountRef.current = 0;
    }
  }, [navigationMode]);

  // Stop any pending clip timer and the audio when the component unmounts
  useEffect(() => {
    return () => {
      clearTimeout(clipTimeoutRef.current);
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    const fetchRoute =
      async () => {
        if (
          !showRoute ||
          !userLocation ||
          !searchedLocation
        ) {
          setRouteCoords([]);
          return;
        }

        try {
          const response =
            await fetch(
              `https://router.project-osrm.org/route/v1/driving/${userLocation.lon},${userLocation.lat};${searchedLocation.lon},${searchedLocation.lat}?overview=full&geometries=geojson`
            );

          const data =
            await response.json();

          if (
            !data.routes ||
            !data.routes.length
          ) {
            return;
          }

          const coords =
            data.routes[0].geometry.coordinates.map(
              ([lng, lat]) => [
                lat,
                lng,
              ]
            );

          setRouteCoords(coords);
        } catch (error) {
          console.error(error);
        }
      };

    fetchRoute();
  }, [
    showRoute,
    userLocation,
    searchedLocation,
  ]);

  useEffect(() => {
    if (
      !navigationMode ||
      !userLocation ||
      routeCoords.length === 0
    ) {
      return;
    }

    let minDistance =
      Infinity;

    routeCoords.forEach(
      ([lat, lon]) => {
        const distance =
          getDistance(
            Number(userLocation.lat),
            Number(userLocation.lon),
            lat,
            lon
          );

        minDistance =
          Math.min(
            minDistance,
            distance
          );
      }
    );

    if (
      minDistance > 20 &&
      !hasPlayedWarning
    ) {
      const audio = audioRef.current;

      if (audio) {
        offRouteCountRef.current += 1;

        // A new warning replaces any pending clip timer from an earlier one,
        // so a leftover timer can't cut off a later full-length playback
        clearTimeout(clipTimeoutRef.current);

        audio.currentTime = 0;
        audio.play().catch(() => {});

        // First two off-route events: cut the sound off after 1.5 seconds.
        // From the third on, let it play to the end.
        if (offRouteCountRef.current <= 2) {
          clipTimeoutRef.current = setTimeout(() => {
            audio.pause();
          }, 1500);
        }
      }

      setHasPlayedWarning(
        true
      );
    }

    if (
      minDistance <= 20
    ) {
      setHasPlayedWarning(
        false
      );
    }
  }, [
    userLocation,
    routeCoords,
    navigationMode,
    hasPlayedWarning,
  ]);

  return (
    <MapContainer
      center={center}
      zoom={15}
      className="map-container"
    >
      <ChangeView
        center={center}
        showRoute={showRoute}
        navigationMode={
          navigationMode
        }
      />

      <TileLayer
        attribution="© OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {navigationMode &&
        userLocation && (
          <NavigationFollow
            userLocation={
              userLocation
            }
            navigationMode={
              navigationMode
            }
          />
        )}

      {showRoute &&
        routeCoords.length > 0 && (
          <>
            {!navigationMode && (
              <FitBounds
                routeCoords={
                  routeCoords
                }
              />
            )}

            <Polyline
              positions={routeCoords}
              pathOptions={{
                color: "#1a73e8",
                weight: 6,
                opacity: 0.9,
              }}
            />
          </>
        )}

      {searchedLocation && (
        <Marker
          position={[
            Number(
              searchedLocation.lat
            ),
            Number(
              searchedLocation.lon
            ),
          ]}
          icon={
            searchLocationIcon
          }
        >
          <Popup>
            {
              searchedLocation.display_name
            }
          </Popup>
        </Marker>
      )}

      {userLocation &&
        !navigationMode && (
          <Marker
            position={[
              Number(
                userLocation.lat
              ),
              Number(
                userLocation.lon
              ),
            ]}
            icon={
              defaultuserLocationIcon
            }
          >
            <Popup>
              Your Location
            </Popup>
          </Marker>
        )}

      {userLocation &&
        navigationMode && (
          <Marker
            position={[
              Number(
                userLocation.lat
              ),
              Number(
                userLocation.lon
              ),
            ]}
            icon={
              userLocationIcon
            }
          >
            <Popup>
              Your Location
            </Popup>
          </Marker>
        )}
    </MapContainer>
  );
}

export default MapView;