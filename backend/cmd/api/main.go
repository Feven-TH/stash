package main

import (
    "log"
    "net/http"

    "github.com/gin-gonic/gin"
    "stash/backend/internal/config"
    "stash/backend/internal/database"
)

func main() {
    cfg := config.Load()

    db, err := database.Connect(cfg.DatabaseURL)
    if err != nil {
        log.Fatal("Database connection failed: ", err)
    }

    log.Println("Database connected successfully")

    sqlDB, err := db.DB()
    if err != nil {
        log.Fatal(err)
    }
    defer sqlDB.Close()

    router := gin.Default()

    router.GET("/health", func(c *gin.Context) {
        c.JSON(http.StatusOK, gin.H{
            "status": "ok",
            "service": "stash-api",
        })
    })

    router.GET("/health/db", func(c *gin.Context) {
        if err := sqlDB.PingContext(c.Request.Context()); err != nil {
            c.JSON(http.StatusServiceUnavailable, gin.H{
                "database": "disconnected",
            })
            return
        }

        c.JSON(http.StatusOK, gin.H{
            "database": "connected",
        })
    })

    if err := router.Run(":" + cfg.Port); err != nil {
        log.Fatal(err)
    }
}