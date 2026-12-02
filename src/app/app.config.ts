import { ApplicationConfig } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withHashLocation } from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './core/api/api.service';
import { sessionExpiredInterceptor } from './core/services/auth.service';

export const appConfig: ApplicationConfig = {
  providers: [
    // Hash URLs work when the app is loaded from file:// inside Electron (Steam build).
    provideRouter(routes, withHashLocation()),
    provideHttpClient(withInterceptors([authInterceptor, sessionExpiredInterceptor])),
  ],
};
