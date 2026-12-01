import axios from "axios";

export const searchLocation = async (query) => {
  try {
    const response = await axios.get(
      "https://nominatim.openstreetmap.org/search",
      {
        params: {
          q: query,
          format: "json",
          limit: 1,
        },
      }
    );

    return response.data[0] || null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const searchPOI = async (
  query,
  lat,
  lon
) => {
  try {
    const response = await axios.get(
      "https://nominatim.openstreetmap.org/search",
      {
        params: {
          q: query,
          format: "json",
          limit: 20,

          viewbox: `${
            lon - 0.1
          },${
            lat + 0.1
          },${
            lon + 0.1
          },${
            lat - 0.1
          }`,

          bounded: 1,
        },
      }
    );

    return response.data;
  } catch (error) {
    console.log(error);
    return [];
  }
};

export const getSuggestions = async (
  query,
  userLocation
) => {
  if (!query.trim()) return [];

  let url =
    `https://photon.komoot.io/api/?q=${encodeURIComponent(
      query
    )}&limit=8`;

  if (userLocation) {
    url +=
      `&lon=${userLocation.lon}` +
      `&lat=${userLocation.lat}`;
  }

  try {
    const response = await axios.get(url);

    return response.data.features;
  } catch (error) {
    console.log(error);
    return [];
  }
};

// One consistent label for a Photon feature. Also removes repeats such as
// "Kolkata, Kolkata, West Bengal".
export const formatPlace = (feature) => {
  const p = feature.properties || {};

  const parts = [
    p.name || p.street,
    p.city,
    p.state,
    p.country,
  ].filter(Boolean);

  return parts
    .filter((part, i) => part !== parts[i - 1])
    .join(", ");
};

// Convert a Photon feature to the shape the rest of the app uses
// (the same fields MapView already reads from Nominatim results)
export const photonToLocation = (feature) => {
  const [lon, lat] = feature.geometry.coordinates;

  return {
    lat,
    lon,
    display_name: formatPlace(feature),
  };
};

// Photon handles partial and fuzzy text better than Nominatim, so it is
// used as a fallback for typed searches
export const searchPhoton = async (
  query,
  userLocation
) => {
  const results = await getSuggestions(
    query,
    userLocation
  );

  return results.length > 0
    ? photonToLocation(results[0])
    : null;
};