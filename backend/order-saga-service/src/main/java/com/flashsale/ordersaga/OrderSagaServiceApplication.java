package com.flashsale.ordersaga;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class OrderSagaServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(OrderSagaServiceApplication.class, args);
    }
}
