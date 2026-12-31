import '@fontsource-variable/noto-sans';
import '@fontsource-variable/noto-sans-sinhala';
import '@fontsource-variable/noto-sans-tamil';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app.tsx';
import { RequestError } from './lib/api.ts';
import { applyBrand } from './lib/brand.ts';
import { startTranslations } from './lib/i18n.ts';
import './styles.css';

applyBrand();
startTranslations();

const client: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // A session that ended elsewhere sends the person back to sign in.
    onError: (error) => {
      if (error instanceof RequestError && error.code === 'NOT_SIGNED_IN') client.setQueryData(['me'], null);
    },
  }),
  defaultOptions: {
    queries: { retry: (count, error) => count < 2 && error instanceof RequestError && error.code === 'OFFLINE' },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
