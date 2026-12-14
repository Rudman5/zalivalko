import createIconSet from '@expo/vector-icons/createIconSet';
import glyphMap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';

// Ionicons, with the font loaded from this project's assets rather than node_modules: the
// website's build keeps an asset's path, and Netlify's deploy leaves out folders named
// node_modules, so the font would 404 there and every icon show as a square.
export const Ionicons = createIconSet(glyphMap, 'zalivalko-ionicons', require('@/assets/fonts/Ionicons.ttf'));
