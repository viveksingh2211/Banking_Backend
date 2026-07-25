const router = require("express").Router();
const { body } = require("express-validator");
const auth = require("../middleware/auth");
const validate = require("../middleware/validate");
const ctrl = require("../controllers/authController");

router.post(
  "/register",
  [
    body("name").trim().isLength({ min: 2, max: 100 }).withMessage("Name must be 2–100 characters"),
    body("email").trim().isEmail().withMessage("Enter a valid email").normalizeEmail(),
    body("password")
      .isLength({ min: 8 }).withMessage("Password must be at least 8 characters")
      .matches(/[A-Z]/).withMessage("Password needs an uppercase letter")
      .matches(/[0-9]/).withMessage("Password needs a number"),
    body("phone").optional({ values: "falsy" }).isMobilePhone("any").withMessage("Enter a valid phone number"),
  ],
  validate,
  ctrl.register
);

router.post(
  "/login",
  [
    body("email").trim().isEmail().withMessage("Enter a valid email").normalizeEmail(),
    body("password").notEmpty().withMessage("Password is required"),
  ],
  validate,
  ctrl.login
);

router.get("/me", auth, ctrl.me);

module.exports = router;
