import { useState } from "react";

import {
  getSuggestions,
} from "../services/locationApi";

function SearchBar({
  onSearch,
  userLocation,
}) {
  const [city, setCity] = useState("");

  const [suggestions,
    setSuggestions] = useState([]);

  const handleChange = async (
    e
  ) => {
    const value = e.target.value;

    setCity(value);

    if (value.length < 2) {
      setSuggestions([]);
      return;
    }

    try {
      const results =
        await getSuggestions(
          value,
          userLocation
        );
        console.log(results);
      setSuggestions(results);
    } catch (error) {
      console.log(error);
    }
  };

  const handleSubmit = (
    e
  ) => {
    e.preventDefault();

    if (!city.trim()) return;

    onSearch(city);

    setSuggestions([]);
  };

  const selectSuggestion = (
    place
  ) => {

    let locationName =
      [
        place.properties.name,
        place.properties.city,
        place.properties.state,
        place.properties.country,
      ]
        .filter(Boolean)
        .join(", ");

    setCity(locationName);

    setSuggestions([]);

    onSearch(locationName);
  };

  return (
    <div className="search-wrapper">
      <form
        onSubmit={handleSubmit}
      >
        <input
          type="text"
          placeholder="Search location..."
          value={city}
          onChange={handleChange}
        />

        <button type="submit">
          Search
        </button>
      </form>

      {
        suggestions.length > 0 && (
          <ul className="suggestions">
            {
              suggestions.map(
                (place, index) => (
                  <li
                    key={index}
                    onClick={() =>
                      selectSuggestion(
                        place
                      )
                    }
                  >
                    {
                      [
                        place.properties
                          .name,
                        place.properties
                          .city,
                        place.properties
                          .state,
                        place.properties
                          .country,
                      ]
                        .filter(Boolean)
                        .join(", ")
                    }
                  </li>
                )
              )
            }
          </ul>
        )
      }
    </div>
  );
}

export default SearchBar;