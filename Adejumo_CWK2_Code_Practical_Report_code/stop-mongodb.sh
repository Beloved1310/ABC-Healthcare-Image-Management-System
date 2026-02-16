#!/bin/bash

# Stop MongoDB databases

echo "🛑 Stopping MongoDB databases..."
docker-compose -f docker-compose.soa.yml stop mongodb-auth mongodb-patient mongodb-image mongodb-diagnostic mongodb-financial mongodb-audit

echo "✅ MongoDB databases stopped."



