const airports = require('./airports');

const notBritishMsg = 'Either the Arrival or Departure port must be a UK port';

function includesOneBritishAirport(airports) {
  if (!airports.every((airport) => Boolean(airport))) {
    return true;
  }
  if (!airports.every((airport) => airport.match(/^[A-Z]{3,4}$/))) {
    //we can only check with airports codes (IATA, ICAO). If our airports are lat/long then we do not apply this restriction.
    return true;
  }

  const airport0 = findAirportForCode(airports[0]);
  const airport1 = findAirportForCode(airports[1]);

  return (airport0 && airport0.british) || (airport1 && airport1.british);
}

function findAirportForCode(airportCode) {
  return airports.findByCode(airportCode);
}

//TODO: include this function into includesOneBritishAirport instead of more confusing logic implemented there
function isBritishAirport(airportCode) {
  const airport = airports.findByCode(airportCode);

  if (airport == null) {
    throw new Error(`no airport matched code ${airportCode}`);
  }
  return airport.british;
}

function isJourneyUKInbound(departureCode, arrivalCode) {
  const arrivalAirfield = airports.findByCode(arrivalCode);
  const departureAirfield = airports.findByCode(departureCode);

  if (departureAirfield && isAirportBritishOrCrownDependency(departureAirfield)) {
    return false; // we know departure and is within UK
  }

  if (arrivalAirfield && !isAirportBritishOrCrownDependency(arrivalAirfield)) {
    return false; // we know arrival airfield and not in UK
  }

  return true; //both unkown; don't know arrival but departure outside UK; don't know departure but arrival in UK
}

function isAirportBritishOrCrownDependency(airport) {
  return airport.british || airport.crownDependency;
}

function matchesFlightDirectionPort(flightDirection, airportCode, ukDirection, otherDirection) {
  return flightDirection === otherDirection || (flightDirection === ukDirection && isBritishAirport(airportCode));
}

function isFlightDirectionMatchesDeparturePort(voyageObj) {
  return matchesFlightDirectionPort(voyageObj.flightDirection, voyageObj.departurePort, 'From the UK', 'To the UK');
}

function isFlightDirectionMatchesArrivalPort(voyageObj) {
  return matchesFlightDirectionPort(voyageObj.flightDirection, voyageObj.arrivalPort, 'To the UK', 'From the UK');
}

module.exports = {
  includesOneBritishAirport,
  notBritishMsg,
  isBritishAirport,
  isJourneyUKInbound,
  isFlightDirectionMatchesArrivalPort,
  isFlightDirectionMatchesDeparturePort,
};
