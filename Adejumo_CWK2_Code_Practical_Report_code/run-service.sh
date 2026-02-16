#!/bin/bash

# Run a service from terminal
# Usage: ./run-service.sh <service-name>
# Example: ./run-service.sh auth-service

if [ -z "$1" ]; then
    echo "❌ Usage: ./run-service.sh <service-name>"
    echo ""
    echo "Available services:"
    echo "  - auth-service"
    echo "  - patient-service"
    echo "  - image-service"
    echo "  - diagnostic-service"
    echo "  - financial-service"
    echo "  - workflow-service"
    echo "  - query-service"
    echo "  - audit-service"
    exit 1
fi

SERVICE=$1
SERVICE_DIR="services/$SERVICE"

if [ ! -d "$SERVICE_DIR" ]; then
    echo "❌ Service directory not found: $SERVICE_DIR"
    exit 1
fi

echo "🚀 Starting $SERVICE from terminal..."
echo ""

cd "$SERVICE_DIR"

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Load environment variables
if [ -f ".env" ]; then
    echo "📝 Loading .env file..."
    export $(cat .env | grep -v '^#' | xargs)
fi

# Start the service
echo "▶️  Starting $SERVICE..."
npm start



