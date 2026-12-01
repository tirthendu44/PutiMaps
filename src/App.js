import { useState, useEffect, useRef, useCallback } from "react";

import "./App.css";

import SearchBar from "./components/SearchBar";
import MapView from "./components/MapView";
import SplashScreen from "./components/SplashScreen";

import {
  searchLocation,
  searchPOI,
} from "./services/locationApi";

import myLocationIcon from "./assets/my-location.png";
import directionIcon from "./assets/direction.png";
import loadingCar from "./assets/loading_car.gif";
import wawawa from "./assets/wawawa.ogg";

function App() {
  const [searchedLocation, setSearchedLocation] =
    useState(null);

  const [userLocation, setUserLocation] =
    useState(null);

  const [showRoute, setShowRoute] =
    useState(false);

  const [navigationMode, setNavigationMode] =
    useState(false);

  const [heading, setHeading] =
    useState(0);

  const [
    isLoadingNavigation,
    setIsLoadingNavigation,
  ] = useState(false);

  // Loading screen shown when the site opens
  const [showSplash, setShowSplash] =
    useState(true);

  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
  }, []);

  // Real loading milestones that drive the splash screen's bar
  const [pageLoaded, setPageLoaded] =
    useState(false);

  const [locationSettled, setLocationSettled] =
    useState(false);

  const [tilesLoaded, setTilesLoaded] =
    useState(false);

  const handleTilesLoaded = useCallback(() => {
    setTilesLoaded(true);
  }, []);

  // Page assets and fonts finished loading
  useEffect(() => {
    let cancelled = false;

    const pageReady = new Promise((resolve) => {
      if (document.readyState === "complete") {
        resolve();
      } else {
        window.addEventListener("load", resolve, {
          once: true,
        });
      }
    });

    const fontsReady = document.fonts?.ready
      ? document.fonts.ready
      : Promise.resolve();

    Promise.all([pageReady, fontsReady])
      .catch(() => {})
      .then(() => {
        if (!cancelled) setPageLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Bumped every time the "my location" button is pressed. MapView flies to
  // the user's location whenever this number changes.
  const [recenterSignal, setRecenterSignal] =
    useState(0);

  // True while navigation is starting or running. A ref (not just state) so
  // async handlers like handleSearch see the latest value after an await.
  const navigationLockedRef = useRef(false);

  useEffect(() => {
    navigationLockedRef.current =
      navigationMode || isLoadingNavigation;
  }, [navigationMode, isLoadingNavigation]);

  useEffect(() => {
    const watchId =
      navigator.geolocation.watchPosition(
        (position) => {

          // The device has responded with a reading (even a rough one)
          setLocationSettled(true);

          if (
            position.coords.accuracy > 50
          ) {
            return;
          }

          setUserLocation((prev) => {

            const newLat =
              position.coords.latitude;

            const newLon =
              position.coords.longitude;

            if (!prev) {
              return {
                lat: newLat,
                lon: newLon,
                display_name:
                  "My Location",
              };
            }

            const distance =
              Math.sqrt(
                Math.pow(
                  newLat - prev.lat,
                  2
                ) +
                  Math.pow(
                    newLon - prev.lon,
                    2
                  )
              );

            if (
              distance <
              0.00005
            ) {
              return prev;
            }

            return {
              lat: newLat,
              lon: newLon,
              display_name:
                "My Location",
            };
          });

        },
        (error) => {
          console.error(error);

          // Location failed, so there is nothing more to wait for
          setLocationSettled(true);

          alert(
            "Location access denied"
          );
        },
        {
          enableHighAccuracy: true,
          maximumAge: 2000,
          timeout: 15000,
        }
      );

    return () => {
      navigator.geolocation.clearWatch(
        watchId
      );
    };
  }, []);

  useEffect(() => {
    let handleOrientation = null;
    let cancelled = false;

    const enableOrientation =
      async () => {
        try {

          if (
            typeof DeviceOrientationEvent !==
              "undefined" &&
            typeof DeviceOrientationEvent
              .requestPermission ===
              "function"
          ) {
            const permission =
              await DeviceOrientationEvent.requestPermission();

            if (
              permission !== "granted"
            ) {
              return;
            }
          }

          if (cancelled) return;

          handleOrientation =
            (event) => {
              let currentHeading = 0;

              if (
                event.webkitCompassHeading
              ) {
                currentHeading =
                  event.webkitCompassHeading;
              } else if (
                event.alpha != null
              ) {
                currentHeading =
                  360 -
                  event.alpha;
              }

              setHeading(
                Math.round(
                  currentHeading
                )
              );
            };

          window.addEventListener(
            "deviceorientation",
            handleOrientation,
            true
          );

        } catch (err) {
          console.error(err);
        }
      };

    enableOrientation();

    // Remove the same function that was added (the old cleanup passed a new
    // empty function, which removed nothing)
    return () => {
      cancelled = true;

      if (handleOrientation) {
        window.removeEventListener(
          "deviceorientation",
          handleOrientation,
          true
        );
      }
    };
  }, []);

  const handleSearch =
    async (query) => {
      // Don't let a search change the destination while navigating
      if (navigationLockedRef.current) {
        return;
      }

      let result =
        await searchLocation(query);

      if (
        !result &&
        userLocation
      ) {
        const poiResults =
          await searchPOI(
            query,
            userLocation.lat,
            userLocation.lon
          );

        if (
          poiResults &&
          poiResults.length > 0
        ) {
          result =
            poiResults[0];
        }
      }

      // Navigation may have started while the search was in flight
      if (navigationLockedRef.current) {
        return;
      }

      if (result) {
        setSearchedLocation(
          result
        );

        setShowRoute(false);

        setNavigationMode(
          false
        );
      } else {
        alert(
          "No matching location found."
        );
      }
    };

  const getMyLocation = () => {
    // While navigating the map already follows you, and this button must not
    // end the trip
    if (navigationLockedRef.current) {
      return;
    }

    // watchPosition already keeps userLocation fresh, so use it right away
    // instead of waiting for a brand-new GPS fix
    if (userLocation) {
      setShowRoute(false);

      setNavigationMode(false);

      // Tell MapView to fly to the user's location, even if it is already
      // focused there or the user has dragged/pinched away
      setRecenterSignal((n) => n + 1);

      return;
    }

    // No location yet (for example the watcher is still waiting for an
    // accurate enough fix): ask once, accepting a recent cached position
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          display_name:
            "My Location",
        });

        setShowRoute(false);

        setNavigationMode(false);

        setRecenterSignal((n) => n + 1);
      },
      () => {
        alert(
          "Unable to fetch location."
        );
      },
      {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 10000,
      }
    );
  };

  const removeLocation = () => {
    setSearchedLocation(null);

    setShowRoute(false);

    setNavigationMode(false);
  };

  const startNavigation = () => {
    setIsLoadingNavigation(true);

    setTimeout(() => {
      setIsLoadingNavigation(false);

      setNavigationMode(true);
    }, 3000);
  };

  return (
    <div className="app">

      {showSplash && (
        <SplashScreen
          progress={
            (pageLoaded ? 20 : 0) +
            (locationSettled ? 40 : 0) +
            (tilesLoaded ? 40 : 0)
          }
          onDone={handleSplashDone}
        />
      )}

      <SearchBar
        onSearch={handleSearch}
        userLocation={userLocation}
      />

      {searchedLocation && (
        <div className="location-pill">
          <span>
            {
              searchedLocation.display_name
                .split(",")[0]
            }
          </span>

          <button
            className="remove-location"
            onClick={
              removeLocation
            }
          >
            ✕
          </button>
        </div>
      )}

      {searchedLocation &&
        userLocation &&
        !showRoute && (
          <button
            className="direction-btn"
            onClick={() =>
              setShowRoute(true)
            }
          >
            <img
              src={
                directionIcon
              }
              alt="Directions"
              className="direction-icon"
            />
          </button>
        )}

      {searchedLocation &&
        userLocation &&
        showRoute &&
        !navigationMode && (
          <button
            className="drive-btn"
            onClick={
              startNavigation
            }
          >
            🚗
          </button>
        )}

      <button
        className="location-btn"
        onClick={
          getMyLocation
        }
      >
        <img
          src={myLocationIcon}
          alt="My Location"
          className="location-icon"
        />
      </button>

      {isLoadingNavigation && (
        <div className="navigation-loader">
          <img
            src={loadingCar}
            alt="Loading"
            className="loading-car-gif"
          />
        </div>
      )}

      <MapView
        searchedLocation={
          searchedLocation
        }
        userLocation={
          userLocation
        }
        showRoute={showRoute}
        navigationMode={
          navigationMode
        }
        heading={heading}
        offRouteSound={wawawa}
        recenterSignal={
          recenterSignal
        }
        onTilesLoaded={
          handleTilesLoaded
        }
      />

    </div>
  );
}

export default App;