FROM node:24-alpine AS build
WORKDIR /app

ARG VITE_ETL_WS_URL
ARG VITE_MODE
ARG VITE_ETL_API_URL
ARG VITE_API_URL

COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Nginx sans privilège : écoute sur 8080, tourne sous l'utilisateur nginx
FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
