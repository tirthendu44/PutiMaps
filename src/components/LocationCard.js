function LocationCard({ location }) {

  return (
    <div className="card">

      <h2>Location Details</h2>

      <p>
        <strong>Name:</strong>
        {location.display_name}
      </p>

      <p>
        <strong>Latitude:</strong>
        {location.lat}
      </p>

      <p>
        <strong>Longitude:</strong>
        {location.lon}
      </p>

    </div>
  );
}

export default LocationCard;