FROM node:18-alpine

WORKDIR /app

# Copy shared library first and install
COPY shared /app/shared
WORKDIR /app/shared
RUN npm install

# Copy gateway package.json and update shared path
WORKDIR /app
COPY gateway/package.json ./package.json.tmp

# Update the shared dependency path for Docker context
RUN sed 's|"file:../shared"|"file:/app/shared"|g' package.json.tmp > package.json && rm -f package.json.tmp

# Install gateway dependencies (without package-lock.json to avoid path issues)
RUN npm install --package-lock=false

# Copy gateway source code
COPY gateway/src ./src

EXPOSE 4000

CMD ["npm", "start"]
