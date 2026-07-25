const router = require("express").Router();
const { body } = require("express-validator");
const auth = require("../middleware/auth");
const validate = require("../middleware/validate");
const logRoute = require("../middleware/logRoute");
const ctrl = require("../controllers/userController");

router.use(auth); // everything below requires a valid JWT

router.get("/profile", ctrl.getProfile);

router.put(
  "/profile",
  logRoute("profile:update"),
  [
    body("name").optional().trim().isLength({ min: 2, max: 100 }).withMessage("Name must be 2–100 characters"),
    body("phone").optional({ values: "falsy" }).isMobilePhone("any").withMessage("Enter a valid phone number"),
  ],
  validate,
  ctrl.updateProfile
);

router.put(
  "/change-password",
  [
    body("currentPassword").notEmpty().withMessage("Current password is required"),
    body("newPassword")
      .isLength({ min: 8 }).withMessage("New password must be at least 8 characters")
      .matches(/[A-Z]/).withMessage("New password needs an uppercase letter")
      .matches(/[0-9]/).withMessage("New password needs a number"),
  ],
  validate,
  ctrl.changePassword
);

module.exports = router;
