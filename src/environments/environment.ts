export const environment = {
  production: true,
  /**
   * Vazio de propósito também em produção: as chamadas vão para caminhos
   * relativos (/auth, /parking-lots, /public, /me, /uploads, /admin-api, /hubs) na MESMA origem do
   * front, e quem serve o front repassa para a API — no teste local é o
   * tools/serve-pwa.mjs (npm run start:pwa, proxy para localhost:5096) e,
   * no deploy de verdade, o servidor/reverse proxy do domínio.
   * É isso que faz o PWA funcionar pelo ngrok: no celular, "localhost"
   * seria o próprio celular. Se um dia a API ficar em outro domínio,
   * coloque a URL pública dela aqui e libere a origem do front no CORS
   * do backend.
   */
  apiUrl: '',
};
