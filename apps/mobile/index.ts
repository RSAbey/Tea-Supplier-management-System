import { registerRootComponent } from 'expo';
import { App } from './src/app.tsx';
// Android may start the app without a screen to deliver a position, so the task is defined here.
import './src/lib/tracking.ts';

registerRootComponent(App);
