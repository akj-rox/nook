/* Nook — the recorded ambient sounds in /sounds. Real field recordings from Pixabay (Pixabay licence,
   free to use), trimmed to 60-second seamless loops at matched loudness. "Exam hall" is a Nook mix of a
   room tone and pen-on-paper writing. Keys that match old generated sounds (rain, fire, cafe, ...) keep
   saved mixes working. */
(function () {
  'use strict';

  const R = (key, label, icon, group, tags) => ({ key, label, icon, group, tags, file: `sounds/${key}.m4a` });

  window.Nook = window.Nook || {};
  window.Nook.SOUND_CATALOG = [
    R('rain', 'Rain', 'cloud-rain', 'Rain', ['focus', 'sleep']),
    R('light-rain', 'Light rain', 'cloud-drizzle', 'Rain', ['focus', 'sleep']),
    R('heavy-rain', 'Heavy rain', 'umbrella', 'Rain', ['sleep', 'relax']),
    R('thunder', 'Thunderstorm', 'storm', 'Rain', ['relax', 'sleep']),
    R('tent-rain', 'Rain on a tent', 'tent', 'Rain', ['sleep', 'relax']),

    R('waves', 'Ocean', 'waves', 'Nature', ['relax', 'sleep']),
    R('waterfall', 'Waterfall', 'droplet', 'Nature', ['focus', 'sleep']),
    R('wind', 'Wind', 'wind', 'Nature', ['relax', 'sleep']),
    R('fire', 'Fireplace', 'flame', 'Nature', ['relax', 'focus']),
    R('campfire', 'Campfire', 'tent-tree', 'Nature', ['relax']),
    R('night', 'Summer night', 'moon', 'Nature', ['relax', 'sleep']),
    R('countryside', 'Countryside morning', 'sunrise', 'Nature', ['relax']),
    R('birds', 'Birds in the woods', 'bird', 'Nature', ['relax', 'focus']),
    R('underwater', 'Underwater', 'bubbles', 'Nature', ['relax', 'sleep']),
    R('deep-sea', 'Deep sea', 'anchor', 'Nature', ['sleep', 'focus']),
    R('whales', 'Whales', 'fish', 'Nature', ['relax', 'sleep']),

    R('exam-hall', 'Exam hall', 'pencil', 'Places', ['focus']),
    R('library', 'Small library', 'library', 'Places', ['focus']),
    R('cafe', 'Busy café', 'coffee', 'Places', ['focus']),
    R('street-cafe', 'Street café', 'croissant', 'Places', ['focus']),
    R('office', 'Office', 'office', 'Places', ['focus']),
    R('park', 'City park', 'trees', 'Places', ['relax', 'focus']),
    R('nyc', 'NYC street', 'city', 'Places', ['focus']),
    R('airport', 'Airport terminal', 'takeoff', 'Places', ['focus']),
    R('airplane', 'Airplane cabin', 'plane', 'Places', ['sleep', 'focus']),
    R('train', 'Commuter train', 'train', 'Places', ['relax', 'sleep']),
    R('kitchen', 'Home kitchen', 'pot', 'Places', ['relax']),
    R('bowling', 'Bowling alley', 'bowling', 'Places', ['relax']),

    R('typing', 'Laptop keyboard', 'keyboard', 'Things', ['focus']),
    R('clock', 'Clock ticking', 'alarm-clock', 'Things', ['focus']),
    R('purr', 'Cat purr', 'cat', 'Things', ['relax', 'sleep']),
    R('vinyl', 'Record player static', 'vinyl', 'Things', ['focus', 'relax']),
    R('space', 'Outer space rumble', 'orbit', 'Things', ['focus', 'sleep']),
    R('aircon', 'Air conditioner', 'snowflake', 'Things', ['sleep', 'focus']),
    R('fan', 'Room fan', 'fan', 'Things', ['sleep', 'focus']),
  ];
})();
