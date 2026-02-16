#!/bin/bash

# Start only MongoDB databases in Docker
# Services will run from terminal and connect to these databases

echo "🐳 Starting MongoDB databases in Docker..."
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker Desktop."
    exit 1
fi

# Start only MongoDB containers
echo "Starting MongoDB containers..."
docker-compose -f docker-compose.soa.yml up -d mongodb-auth mongodb-patient mongodb-image mongodb-diagnostic mongodb-financial mongodb-audit

echo ""
echo "⏳ Waiting for MongoDB databases to be ready..."
sleep 5

# Check status
echo ""
echo "📊 MongoDB Status:"
docker-compose -f docker-compose.soa.yml ps mongodb-auth mongodb-patient mongodb-image mongodb-diagnostic mongodb-financial mongodb-audit

echo ""
echo "✅ MongoDB databases are running!"
echo ""
echo "MongoDB Connection URLs:"
echo "  Auth:       mongodb://localhost:27018/ims_auth"
echo "  Patient:    mongodb://localhost:27019/ims_patient"
echo "  Image:      mongodb://localhost:27020/ims_image"
echo "  Diagnostic: mongodb://localhost:27021/ims_diagnostic"
echo "  Financial:  mongodb://localhost:27022/ims_financial"
echo "  Audit:      mongodb://localhost:27023/ims_audit"
echo ""
echo "🚀 You can now run services from terminal:"
echo "   cd services/auth-service && npm start"
echo "   cd services/patient-service && npm start"
echo "   etc..."



