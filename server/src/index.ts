import { app } from './app';
import { config } from './config/env';

app.listen(config.PORT, () => {
  console.log(`GymBridge listening on port ${config.PORT}`);
});
