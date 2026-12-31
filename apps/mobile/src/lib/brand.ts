import Constants from 'expo-constants';

interface Brand {
  appName: string;
  phone: string;
  defaultLanguage: 'si' | 'ta' | 'en';
  colors: Record<'primary' | 'onPrimary' | 'background' | 'surface' | 'text' | 'textMuted' | 'warning' | 'danger' | 'info', string>;
}
export const brand = Constants.expoConfig!.extra!['brand'] as Brand;
