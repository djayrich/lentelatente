export default {
  server: {
    proxy: {
      '/__drive': {
        target: 'https://www.googleapis.com',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/__drive/, ''),
        headers: {Referer: 'http://localhost:5173/'},
      },
      '/__images': {
        target: 'https://drive.usercontent.google.com',
        changeOrigin: true,
        rewrite: path => `/download?id=${encodeURIComponent(path.split('/').filter(Boolean).at(-1)?.split('?')[0] || '')}&export=view`,
      },
    },
  },
};
