const weatherHeader = document.querySelector('.masthead');
const weatherAttribution = document.querySelector('#weather-attribution');
const weatherApiKey = window.LENTELATENTE_WEATHER?.apiKey?.trim();
const locationCacheKey = 'lentelatente-weather-location';
const conditionsCacheKey = 'lentelatente-weather-conditions';
const weatherThemeMeta = document.querySelector('meta[name="theme-color"]');
let dynamicModeEnabled = false;
let weatherRefreshTimer = null;

const atmosphereColors = {
  day: '#a7d6ef', cloudy: '#bdc9d0', rain: '#aeb8bf',
  twilight: '#173b5b', night: '#0c2742',
};
const atmosphereInk = {
  day: '#17364b', cloudy: '#283740', rain: '#273139',
  twilight: '#f7f4ee', night: '#f7f4ee',
};
const atmosphereMuted = {
  day: '#365b70', cloudy: '#53636b', rain: '#505d64',
  twilight: '#c1d1dc', night: '#c1d1dc',
};

function setAtmosphere(state) {
  const resolvedState = atmosphereColors[state] ? state : 'day';
  const background = atmosphereColors[resolvedState];
  weatherHeader.dataset.atmosphere = state;
  document.documentElement.style.setProperty('--atmosphere-color', background);
  document.documentElement.style.setProperty('--atmosphere-ink', atmosphereInk[resolvedState]);
  document.documentElement.style.setProperty('--atmosphere-muted', atmosphereMuted[resolvedState]);
  if (dynamicModeEnabled) weatherThemeMeta.setAttribute('content', background);
}

function setLocalTimeAtmosphere() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const hour = Number(parts.find(part => part.type === 'hour')?.value || 12);
  const minute = Number(parts.find(part => part.type === 'minute')?.value || 0);
  const minutes = hour * 60 + minute;
  if ((minutes >= 300 && minutes < 420) || (minutes >= 1080 && minutes < 1200)) setAtmosphere('twilight');
  else if (minutes < 300 || minutes >= 1200) setAtmosphere('night');
  else setAtmosphere('day');
}

function readCache(key) {
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    return cached?.expiresAt > Date.now() ? cached.value : null;
  } catch {
    return null;
  }
}

function writeCache(key, value, maxAge) {
  try {
    localStorage.setItem(key, JSON.stringify({value, expiresAt: Date.now() + maxAge}));
  } catch { /* Storage may be disabled; continue without caching. */ }
}

async function fetchJSON(url) {
  const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error(`Weather request failed (${response.status})`);
  return response.json();
}

async function getVisitorLocation() {
  const cached = readCache(locationCacheKey);
  if (cached) return cached;
  const location = await fetchJSON('https://ipwho.is/');
  if (!location.success || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    throw new Error('Could not estimate visitor location');
  }
  const value = {latitude: location.latitude, longitude: location.longitude};
  writeCache(locationCacheKey, value, 12 * 60 * 60 * 1000);
  return value;
}

function atmosphereFromWeather(weather) {
  const conditionId = weather.weather?.[0]?.id || 800;
  const now = weather.dt;
  const sunrise = weather.sys?.sunrise;
  const sunset = weather.sys?.sunset;
  const isPrecipitation = conditionId >= 200 && conditionId < 700;
  const isTwilight = Number.isFinite(sunrise) && Number.isFinite(sunset)
    && ((now >= sunrise - 3600 && now <= sunrise + 3600)
      || (now >= sunset - 3600 && now <= sunset + 3600));

  if (isPrecipitation) return 'rain';
  if (isTwilight) return 'twilight';
  if (Number.isFinite(sunrise) && Number.isFinite(sunset) && (now < sunrise || now >= sunset)) return 'night';
  if ((weather.clouds?.all || 0) >= 85) return 'cloudy';
  return 'day';
}

async function updateWeatherAtmosphere() {
  if (!dynamicModeEnabled) return;
  if (!weatherApiKey) {
    setLocalTimeAtmosphere();
    return;
  }

  weatherAttribution.hidden = false;
  const cached = readCache(conditionsCacheKey);
  if (cached) setAtmosphere(atmosphereFromWeather(cached));

  try {
    const {latitude, longitude} = await getVisitorLocation();
    const query = new URLSearchParams({lat: latitude, lon: longitude, appid: weatherApiKey});
    const weather = await fetchJSON(`https://api.openweathermap.org/data/2.5/weather?${query}`);
    writeCache(conditionsCacheKey, weather, 30 * 60 * 1000);
    setAtmosphere(atmosphereFromWeather(weather));
  } catch (error) {
    console.warn('Weather colours:', error);
    if (!cached) setLocalTimeAtmosphere();
  }
}

window.setDynamicColorMode = enabled => {
  dynamicModeEnabled = Boolean(enabled);
  window.clearInterval(weatherRefreshTimer);
  if (dynamicModeEnabled) {
    setLocalTimeAtmosphere();
    weatherAttribution.hidden = !weatherApiKey;
    updateWeatherAtmosphere();
    weatherRefreshTimer = window.setInterval(updateWeatherAtmosphere, 30 * 60 * 1000);
  } else {
    weatherHeader.removeAttribute('data-atmosphere');
    document.documentElement.style.removeProperty('--atmosphere-color');
    document.documentElement.style.removeProperty('--atmosphere-ink');
    document.documentElement.style.removeProperty('--atmosphere-muted');
    weatherAttribution.hidden = true;
  }
};

document.addEventListener('visibilitychange', () => {
  if (dynamicModeEnabled && !document.hidden) updateWeatherAtmosphere();
});

window.setDynamicColorMode(document.documentElement.dataset.colorMode === 'dynamic');
