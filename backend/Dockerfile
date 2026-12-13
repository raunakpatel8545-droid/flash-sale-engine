# Multi-stage build for Java 21 Spring Boot Multi-Module Services
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

COPY pom.xml .
COPY common-events/pom.xml common-events/pom.xml
COPY api-gateway/pom.xml api-gateway/pom.xml
COPY inventory-service/pom.xml inventory-service/pom.xml
COPY order-saga-service/pom.xml order-saga-service/pom.xml

RUN mvn -B -q dependency:go-offline || true

COPY common-events/src common-events/src
COPY api-gateway/src api-gateway/src
COPY inventory-service/src inventory-service/src
COPY order-saga-service/src order-saga-service/src

ARG SERVICE_NAME
RUN mvn -B -pl ${SERVICE_NAME} -am clean package -DskipTests

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
ARG SERVICE_NAME
COPY --from=builder /build/${SERVICE_NAME}/target/*.jar app.jar

EXPOSE 8080 8081 8082
ENTRYPOINT ["java", "-Xms128m", "-Xmx320m", "-XX:+UseG1GC", "-jar", "app.jar"]
