import express from "express";
import {
  addProduct,
  getProducts,
  getProductsById,
  updateProduct,
  deleteProduct,
  rateProduct,
} from "../controllers/productsController.js";
import { validateToken } from "../middlewares/validateToken.js";

const router = express.Router();

router.get("/", getProducts);

router.get("/:id", getProductsById);

router.post("/:id/rating", validateToken, rateProduct);

router.post("/", addProduct);

router.patch("/:id", updateProduct);

router.delete("/:id", deleteProduct);

export default router;
