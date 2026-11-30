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