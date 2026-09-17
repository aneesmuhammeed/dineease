# Use the official Playwright image which includes Node.js and all browser dependencies
FROM mcr.microsoft.com/playwright:v1.43.0-jammy

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies (this will skip downloading playwright browsers since the base image has them)
RUN npm install

# Copy source code and Prisma schema
COPY . .

# Generate Prisma client
RUN npx prisma generate

# Ensure Playwright browsers are properly linked
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

# Expose port if needed (WhatsApp bots usually don't need ports, but Render might expect one for web services)
EXPOSE 3000

# Start script
CMD npx prisma migrate deploy && npx tsx src/index.ts
