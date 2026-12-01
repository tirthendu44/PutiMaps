import { useState, useRef, useEffect } from "react";

import {
  getSuggestions,
  formatPlace,
  photonToLocation,
} from "../services/locationApi";

function SearchBar({ onSearch, userLocation }) {
  const [city, setCity] = useState("");
  const [suggestions, setSuggestions] = useState([]);

  // Incremented whenever pending suggestion requests should be ignored
  const requestId = useRef(0);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  // Closes the list AND invalidates any request still in flight, so a late
  // response can't reopen it
  const closeSuggestions = () => {
    requestId.current++;
    clearTimeout(timer.current);
    setSuggestions([]);
  };

  const handleChange = (e) => {
    const value = e.target.value;
    setCity(value);

    clearTimeout(timer.current);

    if (value.trim().length < 2) {
      requestId.current++;
      setSuggestions([]);
      return;
    }

    // Debounce so there isn't a request for every keystroke
    timer.current = setTimeout(async () => {
      const id = ++requestId.current;

      const results = await getSuggestions(
        value,
        userLocation
      );

      // Ignore stale responses (user kept typing, selected, or submitted)
      if (id !== requestId.current) return;

      setSuggestions(results);
    }, 300);
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (!city.trim()) return;

    closeSuggestions();
    onSearch(city);
  };

  const selectSuggestion = (place) => {
    closeSuggestions();
    setCity(formatPlace(place));

    // Pass the location itself (it already has coordinates), not a text query
    onSearch(photonToLocation(place));
  };

  return (
    <div className="search-wrapper">
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Search location..."
          value={city}
          onChange={handleChange}
        />

        <button type="submit">Search</button>
      </form>

      {suggestions.length > 0 && (
        <ul className="suggestions">
          {suggestions.map((place, index) => (
            <li
              key={index}
              onClick={() => selectSuggestion(place)}
            >
              {formatPlace(place)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default SearchBar;