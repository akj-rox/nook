/* Nook — the recorded ambient sounds in /sounds. Real field recordings from Pixabay (Pixabay licence,
   free to use), trimmed to 60-second seamless loops at matched loudness. "Exam hall" is a Nook mix of a
   room tone and pen-on-paper writing. Keys that match old generated sounds (rain, fire, cafe, ...) keep
   saved mixes working. */
(function () {
  'use strict';

  const R = (key, label, icon, group, tags) => ({ key, label, icon, group, tags, file: `sounds/${key}.m4a` });

  window.Nook = window.Nook || {};
  window.Nook.SOUND_CATALOG = [
    R('rain', 'Rain', '🌧', 'Rain', ['focus', 'sleep']),
    R('light-rain', 'Light rain', '🌦', 'Rain', ['focus', 'sleep']),
    R('heavy-rain', 'Heavy rain', '☔', 'Rain', ['sleep', 'relax']),
    R('thunder', 'Thunderstorm', '⛈', 'Rain', ['relax', 'sleep']),
    R('tent-rain', 'Rain on a tent', '⛺', 'Rain', ['sleep', 'relax']),

    R('waves', 'Ocean', '🌊', 'Nature', ['relax', 'sleep']),
    R('waterfall', 'Waterfall', '💧', 'Nature', ['focus', 'sleep']),
    R('wind', 'Wind', '🍃', 'Nature', ['relax', 'sleep']),
    R('fire', 'Fireplace', '🔥', 'Nature', ['relax', 'focus']),
    R('campfire', 'Campfire', '🏕', 'Nature', ['relax']),
    R('night', 'Summer night', '🦗', 'Nature', ['relax', 'sleep']),
    R('countryside', 'Countryside morning', '🌄', 'Nature', ['relax']),
    R('birds', 'Birds in the woods', '🐦', 'Nature', ['relax', 'focus']),
    R('underwater', 'Underwater', '🫧', 'Nature', ['relax', 'sleep']),
    R('deep-sea', 'Deep sea', '🌌', 'Nature', ['sleep', 'focus']),
    R('whales', 'Whales', '🐋', 'Nature', ['relax', 'sleep']),

    R('exam-hall', 'Exam hall', '📝', 'Places', ['focus']),
    R('library', 'Small library', '📚', 'Places', ['focus']),
    R('cafe', 'Busy café', '☕', 'Places', ['focus']),
    R('street-cafe', 'Street café', '🥐', 'Places', ['focus']),
    R('office', 'Office', '🏢', 'Places', ['focus']),
    R('park', 'City park', '🌳', 'Places', ['relax', 'focus']),
    R('nyc', 'NYC street', '🗽', 'Places', ['focus']),
    R('airport', 'Airport terminal', '🛫', 'Places', ['focus']),
    R('airplane', 'Airplane cabin', '✈', 'Places', ['sleep', 'focus']),
    R('train', 'Commuter train', '🚆', 'Places', ['relax', 'sleep']),
    R('kitchen', 'Home kitchen', '🍳', 'Places', ['relax']),
    R('bowling', 'Bowling alley', '🎳', 'Places', ['relax']),

    R('typing', 'Laptop keyboard', '⌨', 'Things', ['focus']),
    R('clock', 'Clock ticking', '🕰', 'Things', ['focus']),
    R('purr', 'Cat purr', '🐈', 'Things', ['relax', 'sleep']),
    R('vinyl', 'Record player static', '📀', 'Things', ['focus', 'relax']),
    R('space', 'Outer space rumble', '🪐', 'Things', ['focus', 'sleep']),
    R('aircon', 'Air conditioner', '❄', 'Things', ['sleep', 'focus']),
    R('fan', 'Room fan', '🌀', 'Things', ['sleep', 'focus']),
  ];
})();
