FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
ARG SERVICE
WORKDIR /repo
COPY src src
RUN dotnet publish src/$SERVICE -c Release -o /out
FROM mcr.microsoft.com/dotnet/aspnet:11.0
WORKDIR /app
COPY --from=build /out .
USER $APP_UID
