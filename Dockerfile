# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files
COPY apps/frontend/package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY apps/frontend/ ./

# Build the app
RUN npm run build

# Production stage
FROM nginx:alpine

# Copy built assets from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy custom nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# The report form's API, a dependency-free Node server that the image's entrypoint starts beside nginx
# (the Node binary and the two libraries it links to come from the build stage)
COPY --from=builder /usr/local/bin/node /usr/local/bin/
COPY --from=builder /usr/lib/libstdc++.so.6 /usr/lib/libgcc_s.so.1 /usr/lib/
COPY apps/frontend/package.json /app/
COPY apps/frontend/public/issue-report.js /app/public/
COPY apps/frontend/server/ /app/server/
RUN ln -s /app/server/start.sh /docker-entrypoint.d/50-issue-api.sh

# Expose port 8080 for Cloud Run
EXPOSE 8080

# Start nginx
CMD ["nginx", "-g", "daemon off;"]
