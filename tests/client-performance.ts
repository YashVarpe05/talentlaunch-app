import assert from "node:assert/strict";
import {
  classifyPerformanceDevice,
  createWebVitalProperties,
  markRouteTransition,
  measureRouteTransition,
  sanitizePerformancePath,
} from "../src/lib/client-performance";

assert.equal(classifyPerformanceDevice(390), "mobile");
assert.equal(classifyPerformanceDevice(768), "tablet");
assert.equal(classifyPerformanceDevice(1440), "desktop");
assert.equal(sanitizePerformancePath("/dashboard/admin/users/user_private?tab=resume"), "/dashboard/admin/users/:id");
assert.equal(sanitizePerformancePath("https://talentlaunch.test/dashboard/applications/123e4567-e89b-12d3-a456-426614174000?secret=value"), "/dashboard/applications/:id");

assert.deepEqual(
  createWebVitalProperties({ name: "LCP", value: 1234.6, delta: 120.4, rating: "good", navigationType: "navigate" }, "/dashboard/career?private=value", 390),
  {
    path: "/dashboard/career",
    metric_name: "LCP",
    metric_value: 1235,
    metric_delta: 120,
    rating: "good",
    navigation_type: "navigate",
    device_class: "mobile",
    experience: "page_load",
  },
);
assert.equal(createWebVitalProperties({ name: "custom", value: 1, delta: 1 }, "/dashboard", 1440), null);

Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { location: { origin: "https://talentlaunch.test", pathname: "/dashboard" }, innerWidth: 1440 },
});
markRouteTransition("/dashboard/admin/users/user_private?tab=resume", "push");
window.location.pathname = "/dashboard/admin/users/user_private";
markRouteTransition("/dashboard/admin/users/user_private", "push");
const committed = measureRouteTransition("/dashboard/admin/users/user_private", "commit");
assert.equal(committed?.route_from, "/dashboard");
assert.equal(committed?.route_to, "/dashboard/admin/users/:id");
assert.equal(committed?.phase, "commit");
assert.equal(measureRouteTransition("/dashboard/admin/users/user_private", "commit"), null, "commit is emitted once");
assert.equal(measureRouteTransition("/dashboard/admin/users/user_private", "settled")?.phase, "settled");
assert.equal(measureRouteTransition("/dashboard/admin/users/user_private", "settled"), null, "settled clears the pending transition");
Reflect.deleteProperty(globalThis, "window");

console.log("client performance tests passed");
