'use strict';

const countryData = require('./data/country-centroids.json');

const BASE_RATE_BPS = 500;
const DISTANCE_BAND_KM = 1000;
const RATE_INCREMENT_BPS = 25;
const MAX_RATE_BPS = 800;
const BASE_RATE = BASE_RATE_BPS / 10000;
const RATE_INCREMENT = RATE_INCREMENT_BPS / 10000;
const MAX_RATE = MAX_RATE_BPS / 10000;
const PREMIUM_DISCOUNT = 0.25;
const EARTH_RADIUS_KM = 6371;

const countries = countryData.countries.map(([code, name, latitude, longitude, prefixes]) => ({
  code, name, latitude, longitude, prefixes
}));
const dialingPrefixes = countries
  .flatMap(country => country.prefixes.map(prefix => ({ prefix, country })))
  .sort((a, b) => b.prefix.length - a.prefix.length);

function countryFromPhone(phone) {
  const normalized = String(phone || '').replace(/[\s().-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    const error = new Error('INVALID_PHONE');
    error.code = 'INVALID_PHONE';
    throw error;
  }
  const match = dialingPrefixes.find(item => normalized.startsWith(item.prefix));
  if (!match) {
    const error = new Error('COUNTRY_NOT_SUPPORTED');
    error.code = 'COUNTRY_NOT_SUPPORTED';
    throw error;
  }
  const candidates = dialingPrefixes.filter(item =>
    item.prefix === match.prefix && normalized.startsWith(item.prefix)
  );
  const unique = [...new Map(candidates.map(item => [item.country.code, item.country])).values()];
  if (unique.length !== 1) {
    const error = new Error('COUNTRY_PREFIX_AMBIGUOUS');
    error.code = 'COUNTRY_PREFIX_AMBIGUOUS';
    throw error;
  }
  return unique[0];
}

function distanceKm(origin, destination) {
  const toRadians = degrees => degrees * Math.PI / 180;
  const lat1 = toRadians(origin.latitude);
  const lat2 = toRadians(destination.latitude);
  const deltaLat = toRadians(destination.latitude - origin.latitude);
  const deltaLon = toRadians(destination.longitude - origin.longitude);
  const a = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return Math.round(EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function quoteTransferFee({ amountXaf, senderPhone, recipientPhone, premium = false }) {
  if (!Number.isSafeInteger(amountXaf) || amountXaf < 1 || amountXaf > 100000000) {
    const error = new Error('INVALID_TRANSFER_AMOUNT');
    error.code = 'INVALID_TRANSFER_AMOUNT';
    throw error;
  }
  const origin = countryFromPhone(senderPhone);
  const destination = countryFromPhone(recipientPhone);
  const distance = distanceKm(origin, destination);
  const baseRateBps = Math.min(
    MAX_RATE_BPS,
    BASE_RATE_BPS + Math.floor(distance / DISTANCE_BAND_KM) * RATE_INCREMENT_BPS
  );
  const discountNumerator = premium ? 75 : 100;
  const feeDenominator = 1000000;
  const feeNumerator = amountXaf * baseRateBps * discountNumerator;
  const feeXaf = Math.floor((feeNumerator + feeDenominator - 1) / feeDenominator);
  const baseRate = baseRateBps / 10000;
  const appliedRate = baseRate * discountNumerator / 100;
  return {
    amountXaf,
    senderCountry: origin.code,
    recipientCountry: destination.code,
    distanceKm: distance,
    baseFeeRate: Number(baseRate.toFixed(4)),
    feeRate: Number(appliedRate.toFixed(6)),
    premiumDiscount: premium ? PREMIUM_DISCOUNT : 0,
    feeXaf,
    totalDebitXaf: amountXaf + feeXaf,
    currency: 'XAF',
    maxFeeRate: MAX_RATE
  };
}

module.exports = {
  BASE_RATE, DISTANCE_BAND_KM, RATE_INCREMENT, MAX_RATE, PREMIUM_DISCOUNT,
  BASE_RATE_BPS, RATE_INCREMENT_BPS, MAX_RATE_BPS,
  countryFromPhone, distanceKm, quoteTransferFee
};
