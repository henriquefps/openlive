// SPDX-License-Identifier: AGPL-3.0-only
// First: it replaces the timers everyone else uses.
import './src/background/index.ts';
import { registerRootComponent } from 'expo';
import App from './src/App.tsx';

registerRootComponent(App);
