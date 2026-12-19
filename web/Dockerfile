FROM node:25-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_CONTACT_EMAIL=""
RUN VITE_CONTACT_EMAIL="$VITE_CONTACT_EMAIL" npm run build

FROM nginx:1.29-alpine
# The template is filled from the container environment at start-up, which is how the API token
# reaches the proxy without ever being part of the JavaScript bundle.
ENV API_TOKEN=local-demo
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
