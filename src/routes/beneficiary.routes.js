const router = require("express").Router();
const { body, param } = require("express-validator");
const auth = require("../middleware/auth");
const validate = require("../middleware/validate");
const logRoute = require("../middleware/logRoute");
const ctrl = require("../controllers/beneficiaryController");

router.use(auth);

const beneficiaryRules = (optional = false) => {
  const maybe = (chain) => (optional ? chain.optional() : chain);
  return [
    maybe(body("name").trim().isLength({ min: 2, max: 100 }).withMessage("Name must be 2–100 characters")),
    maybe(
      body("accountNumber")
        .trim()
        .matches(/^\d{8,20}$/)
        .withMessage("Account number must be 8–20 digits")
    ),
    maybe(body("bankName").trim().isLength({ min: 2, max: 100 }).withMessage("Bank name must be 2–100 characters")),
    body("ifsc").optional({ values: "falsy" }).trim().isLength({ min: 4, max: 11 }).withMessage("IFSC looks invalid"),
    body("nickname").optional({ values: "falsy" }).trim().isLength({ max: 50 }).withMessage("Nickname too long"),
  ];
};

router.get("/", ctrl.list);
router.post("/", logRoute("beneficiary:create"), beneficiaryRules(), validate, ctrl.create);
router.put(
  "/:id",
  [param("id").isInt({ min: 1 }).withMessage("Invalid beneficiary id"), ...beneficiaryRules(true)],
  validate,
  ctrl.update
);
router.delete(
  "/:id",
  [param("id").isInt({ min: 1 }).withMessage("Invalid beneficiary id")],
  validate,
  ctrl.remove
);

module.exports = router;
